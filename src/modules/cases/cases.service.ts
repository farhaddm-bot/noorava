/**
 * Support Case service (Stage 2 §6–8) — configurable workflow, authorized
 * transitions, social-worker scoping, separation of duties on approvals,
 * follow-up tasks, assistance (paid amounts), full timeline.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextCaseNo } from "@/modules/codes";
import { notify } from "@/modules/identity/notifications.service";

export const CASE_STATUSES = [
  "registered", "initial_review", "social_assessment", "document_verification",
  "financial_evaluation", "awaiting_approval", "approved", "funding", "in_delivery",
  "follow_up", "suspended", "returned", "closed", "rejected",
] as const;

/**
 * Configurable workflow (§7). Values = allowed target statuses. Rejection is
 * possible until approval; return sends the case back to initial review;
 * suspend freezes active funding/delivery; reopen from closed/rejected.
 */
export const CASE_WORKFLOW: Record<string, string[]> = {
  registered: ["initial_review", "rejected"],
  initial_review: ["social_assessment", "returned", "rejected"],
  social_assessment: ["document_verification", "returned", "rejected"],
  document_verification: ["financial_evaluation", "returned", "rejected"],
  financial_evaluation: ["awaiting_approval", "returned", "rejected"],
  awaiting_approval: ["approved", "rejected", "returned"],
  approved: ["funding", "suspended"],
  funding: ["in_delivery", "suspended"],
  in_delivery: ["follow_up", "suspended"],
  follow_up: ["closed", "suspended"],
  suspended: ["approved", "follow_up", "closed", "rejected"],
  returned: ["initial_review", "closed", "rejected"],
  closed: ["follow_up"], // reopen
  rejected: ["registered"], // reopen
};

/** Required permission per transition target. */
export const CASE_TRANSITION_PERMISSION: Record<string, string> = {
  approved: "case.approve",
  closed: "case.close",
  rejected: "case.approve", // rejection is an authority decision (matrix §3.3)
  // All other transitions are worker/manager work → case.update
};

const CASE_STATUS_FA: Record<string, string> = {
  registered: "ثبت‌شده", initial_review: "بررسی اولیه", social_assessment: "ارزیابی اجتماعی",
  document_verification: "بررسی مدارک", financial_evaluation: "ارزیابی مالی",
  awaiting_approval: "در انتظار تأیید", approved: "تأییدشده", funding: "تأمین اعتبار",
  in_delivery: "در حال پرداخت/تحویل", follow_up: "پیگیری", suspended: "معلق",
  returned: "بازگشت‌خورده", closed: "بسته‌شده", rejected: "ردشده",
};
export function caseStatusFa(s: string): string {
  return CASE_STATUS_FA[s] ?? s;
}

export const CASE_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const PRIORITY_FA: Record<string, string> = { low: "کم", medium: "متوسط", high: "زیاد", urgent: "فوری" };
export function casePriorityFa(p: string): string {
  return PRIORITY_FA[p] ?? p;
}

// ---------------------------------------------------------------------------
// Scope (§8): plain social workers see only cases assigned to them unless a
// manager/admin role with global scope grants more.
// ---------------------------------------------------------------------------
const GLOBAL_CASE_VIEWERS = ["SUPER_ADMIN", "CEO", "SOCIAL_WORK_MANAGER", "OPERATIONS_MANAGER", "AUDITOR", "FINANCE_MANAGER", "REPORT_VIEWER"];

export function caseScopeWhere(actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }> }) {
  const hasGlobal = actor.roles.some((r) => r.scopeType === "global" && GLOBAL_CASE_VIEWERS.includes(r.code));
  if (hasGlobal) return {};
  const deptScopes = actor.roles.filter((r) => r.scopeType === "department" && r.scopeId).map((r) => r.scopeId);
  if (deptScopes.length > 0) {
    return {
      OR: [
        { assignments: { some: { socialWorkerId: actor.userId, unassignedAt: null } } },
        { assignments: { some: { unassignedAt: null, socialWorker: { staffMembership: { departmentId: { in: deptScopes } } } } } },
      ],
    };
  }
  // Assigned-only
  return { assignments: { some: { socialWorkerId: actor.userId, unassignedAt: null } } };
}

async function approvalThresholdToman(): Promise<number> {
  const row = await db.systemSetting.findUnique({ where: { key: "cases.approval_threshold_toman" } });
  const v = row ? Number(JSON.parse(row.valueJson)) : 20_000_000;
  return Number.isFinite(v) ? v : 20_000_000;
}

function recomputePaid(paidAgg: { _sum: { amountToman: number | null } } | null): number {
  return paidAgg?._sum.amountToman ?? 0;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listCases(
  actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }> },
  opts: { q?: string; status?: string; category?: string; priority?: string; assignee?: string; mine?: boolean; page: number; pageSize: number },
) {
  const where = {
    ...caseScopeWhere(actor),
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.category ? { categoryCode: opts.category } : {}),
    ...(opts.priority ? { priority: opts.priority } : {}),
    ...(opts.assignee ? { assignments: { some: { socialWorkerId: opts.assignee, unassignedAt: null } } } : {}),
    ...(opts.mine ? { assignments: { some: { socialWorkerId: actor.userId, unassignedAt: null } } } : {}),
    ...(opts.q
      ? {
          OR: [
            { caseNo: { contains: opts.q } },
            { title: { contains: opts.q } },
            { beneficiary: { person: { OR: [{ firstName: { contains: opts.q } }, { lastName: { contains: opts.q } }] } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.supportCase.count({ where }),
    db.supportCase.findMany({
      where,
      include: {
        beneficiary: { include: { person: { select: { firstName: true, lastName: true } } } },
        assignments: { where: { unassignedAt: null }, select: { socialWorkerId: true, isPrimary: true } },
      },
      orderBy: [{ priority: "desc" }, { openedAt: "desc" }],
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    total,
    rows: rows.map((c) => ({
      id: c.id,
      caseNo: c.caseNo,
      title: c.title,
      categoryCode: c.categoryCode,
      status: c.status,
      statusFa: caseStatusFa(c.status),
      priority: c.priority,
      priorityFa: casePriorityFa(c.priority),
      beneficiaryName: `${c.beneficiary.person.firstName} ${c.beneficiary.person.lastName}`,
      beneficiaryId: c.beneficiaryId,
      beneficiaryCode: c.beneficiary.beneficiaryCode,
      requestedAmountToman: c.requestedAmountToman,
      approvedAmountToman: c.approvedAmountToman,
      paidAmountToman: c.paidAmountToman,
      openedAt: c.openedAt,
      workerIds: c.assignments.map((a) => a.socialWorkerId),
    })),
  };
}

export async function getCase(
  caseId: string,
  actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }> },
  canSeeSensitive: boolean,
) {
  const c = await db.supportCase.findFirst({
    where: { id: caseId, ...caseScopeWhere(actor) },
    include: {
      beneficiary: { include: { person: { select: { id: true, firstName: true, lastName: true, phone: true, nationalId: true } } } },
      statusHistory: { orderBy: { at: "desc" } },
      assignments: { where: { unassignedAt: null } },
      assessments: { orderBy: { assessedAt: "desc" } },
      approvals: { orderBy: { decidedAt: "desc" } },
      tasks: { orderBy: { dueAt: "asc" } },
      documents: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
      assistance: { orderBy: { createdAt: "desc" } },
      interactions: { orderBy: { occurredAt: "desc" }, take: 30 },
    },
  });
  if (!c) throw errors.notFound();
  const remaining = Math.max(0, (c.approvedAmountToman ?? 0) - c.paidAmountToman);
  return {
    id: c.id,
    caseNo: c.caseNo,
    title: c.title,
    description: c.description,
    categoryCode: c.categoryCode,
    priority: c.priority,
    priorityFa: casePriorityFa(c.priority),
    status: c.status,
    statusFa: caseStatusFa(c.status),
    requestedAmountToman: c.requestedAmountToman,
    estimatedCostToman: c.estimatedCostToman,
    approvedAmountToman: c.approvedAmountToman,
    collectedAmountToman: c.collectedAmountToman,
    paidAmountToman: c.paidAmountToman,
    remainingAmountToman: remaining,
    relatedCampaignId: c.relatedCampaignId,
    closureReason: c.closureReason,
    openedAt: c.openedAt,
    closedAt: c.closedAt,
    createdById: c.createdById,
    version: c.version,
    beneficiary: {
      id: c.beneficiary.id,
      beneficiaryCode: c.beneficiary.beneficiaryCode,
      name: `${c.beneficiary.person.firstName} ${c.beneficiary.person.lastName}`,
      personId: c.beneficiary.personId,
      phone: c.beneficiary.person.phone,
      nationalId: canSeeSensitive ? c.beneficiary.person.nationalId : null,
    },
    statusHistory: c.statusHistory.map((h) => ({ id: h.id, from: h.fromStatus, to: h.toStatus, reason: h.reason, actorId: h.actorId, at: h.at })),
    assignments: c.assignments.map((a) => ({ id: a.id, socialWorkerId: a.socialWorkerId, isPrimary: a.isPrimary, assignedAt: a.assignedAt })),
    assessments: c.assessments.map((a) => ({
      id: a.id, kind: a.kind, assessorId: a.assessorId, assessedAt: a.assessedAt,
      needsSummary: canSeeSensitive ? a.needsSummary : null,
      recommendation: a.recommendation, result: a.result,
      sensitiveMasked: !canSeeSensitive,
    })),
    approvals: c.approvals.map((a) => ({ id: a.id, level: a.level, approverId: a.approverId, decision: a.decision, note: a.note, decidedAt: a.decidedAt })),
    tasks: c.tasks.map((t) => ({
      id: t.id, title: t.title, kind: t.kind, dueAt: t.dueAt, assignedToId: t.assignedToId,
      status: t.status, doneAt: t.doneAt, overdue: t.status === "open" && t.dueAt < new Date(),
    })),
    documents: c.documents.map((d) => ({ id: d.id, kind: d.kind, mimeType: d.mimeType, sizeBytes: d.sizeBytes, createdAt: d.createdAt })),
    assistance: c.assistance.map((a) => ({
      id: a.id, kind: a.kind, description: a.description, amountToman: a.amountToman,
      status: a.status, approvedById: a.approvedById, disbursedAt: a.disbursedAt, proposedById: a.proposedById,
    })),
    interactions: c.interactions.map((i) => ({ id: i.id, kind: i.kind, summary: i.summary, occurredAt: i.occurredAt, actorId: i.actorId })),
    allowedTransitions: CASE_WORKFLOW[c.status] ?? [],
    approvalThresholdToman: await approvalThresholdToman(),
    timeline: await getCaseTimeline(caseId, actor),
  };
}

/** Case timeline (§6): merged status changes, approvals, tasks, documents. */
export async function getCaseTimeline(caseId: string, actor: { userId: string; roles: Array<{ code: string; scopeType: string }> }) {
  const c = await db.supportCase.findFirst({
    where: { id: caseId, ...caseScopeWhere(actor) },
    include: {
      statusHistory: { orderBy: { at: "asc" } },
      approvals: { orderBy: { decidedAt: "asc" } },
      assessments: { orderBy: { assessedAt: "asc" } },
      tasks: { orderBy: { dueAt: "asc" } },
      assistance: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!c) throw errors.notFound();
  const events: Array<{ at: Date; kind: string; titleFa: string; detail?: string | null }> = [
    { at: c.openedAt, kind: "opened", titleFa: "ثبت پرونده" },
    ...c.statusHistory.map((h) => ({ at: h.at, kind: "status", titleFa: `تغییر وضعیت: ${caseStatusFa(h.fromStatus) || "—"} → ${caseStatusFa(h.toStatus)}`, detail: h.reason })),
    ...c.assessments.map((a) => ({ at: a.assessedAt, kind: "assessment", titleFa: `ارزیابی ${assessmentKindFa(a.kind)}`, detail: a.recommendation })),
    ...c.approvals.map((a) => ({ at: a.decidedAt, kind: "approval", titleFa: a.decision === "approved" ? `تأیید (${a.level})` : "رد در بررسی", detail: a.note })),
    ...c.tasks.map((t) => ({ at: t.dueAt, kind: "task", titleFa: `کار پیگیری: ${t.title}`, detail: t.status === "done" ? "انجام‌شده" : t.status === "open" ? "در جریان" : "لغوشده" })),
    ...c.assistance.map((a) => ({ at: a.disbursedAt ?? a.createdAt, kind: "assistance", titleFa: a.status === "disbursed" ? `پرداخت ${a.kind === "cash" ? "نقدی" : a.kind === "goods" ? "کالا" : "خدمت"}` : `پیشنهاد کمک (${a.status === "proposed" ? "در انتظار تأیید" : a.status === "approved" ? "تأییدشده" : a.status})`, detail: a.description })),
    ...(c.closedAt ? [{ at: c.closedAt, kind: "closed", titleFa: "بستن پرونده", detail: c.closureReason }] : []),
  ];
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function assessmentKindFa(k: string): string {
  return ({ social: "اجتماعی", document: "مدارک", financial: "مالی" })[k] ?? k;
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
export interface CaseInput {
  beneficiaryId: string;
  categoryCode: string;
  title: string;
  description: string;
  priority?: string;
  requestedAmountToman?: number;
  estimatedCostToman?: number;
  assignedSocialWorkerId?: string;
  relatedCampaignId?: string;
}

async function assertCategory(categoryCode: string) {
  const lookup = await db.lookupValue.findUnique({ where: { family_code: { family: "case_category", code: categoryCode } } });
  if (!lookup || !lookup.isActive) {
    throw errors.validation("Unknown case category", [{ field: "categoryCode", rule: "lookup", expected: "case_category" }]);
  }
}

export async function createCase(input: CaseInput, actor: { userId: string; permissions: Set<string> }, meta: RequestMeta) {
  await assertCategory(input.categoryCode);
  const b = await db.beneficiary.findFirst({ where: { id: input.beneficiaryId, deletedAt: null } });
  if (!b) throw errors.notFound("Beneficiary not found");
  if (input.priority && !(CASE_PRIORITIES as readonly string[]).includes(input.priority)) {
    throw errors.validation("Invalid priority", [{ field: "priority", rule: "enum", expected: CASE_PRIORITIES.join("|") }]);
  }
  const c = await db.supportCase.create({
    data: {
      caseNo: await nextCaseNo(),
      beneficiaryId: input.beneficiaryId,
      categoryCode: input.categoryCode,
      title: input.title.trim(),
      description: input.description.trim(),
      priority: input.priority ?? "medium",
      status: "registered",
      requestedAmountToman: input.requestedAmountToman,
      estimatedCostToman: input.estimatedCostToman,
      assignedSocialWorkerId: input.assignedSocialWorkerId,
      relatedCampaignId: input.relatedCampaignId,
      createdById: actor.userId,
      ...(input.assignedSocialWorkerId
        ? { assignments: { create: { socialWorkerId: input.assignedSocialWorkerId, isPrimary: true, assignedById: actor.userId } } }
        : {}),
    },
  });
  await db.caseStatusHistory.create({
    data: { caseId: c.id, fromStatus: "", toStatus: "registered", reason: "ثبت پرونده", actorId: actor.userId },
  });
  await audit({
    actorUserId: actor.userId,
    action: "case.created",
    entityType: "SupportCase",
    entityId: c.id,
    after: { caseNo: c.caseNo, categoryCode: input.categoryCode, beneficiaryId: input.beneficiaryId },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { caseId: c.id, caseNo: c.caseNo };
}

export async function updateCase(
  caseId: string,
  actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string; scopeType: string }> },
  input: Partial<Pick<CaseInput, "title" | "description" | "priority" | "requestedAmountToman" | "estimatedCostToman" | "assignedSocialWorkerId">> & { version: number },
  meta: RequestMeta,
) {
  const c = await db.supportCase.findFirst({ where: { id: caseId, ...caseScopeWhere(actor) } });
  if (!c) throw errors.notFound();
  if (!actor.permissions.has("case.update")) throw errors.permission("Missing permission case.update");
  if (c.version !== input.version) {
    throw errors.conflict("Case changed by someone else", "پرونده توسط کاربر دیگری تغییر کرده است.");
  }
  if (["closed", "rejected"].includes(c.status)) {
    throw errors.business("Closed cases cannot be edited; reopen first", "پرونده بسته/ردشده قابل ویرایش نیست. ابتدا آن را بازگشایی کنید.");
  }
  const before = { title: c.title, priority: c.priority, requestedAmountToman: c.requestedAmountToman, estimatedCostToman: c.estimatedCostToman };
  const updated = await db.supportCase.update({
    where: { id: caseId },
    data: {
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.requestedAmountToman !== undefined ? { requestedAmountToman: input.requestedAmountToman } : {}),
      ...(input.estimatedCostToman !== undefined ? { estimatedCostToman: input.estimatedCostToman } : {}),
      version: { increment: 1 },
    },
  });
  await audit({
    actorUserId: actor.userId, action: "case.updated", entityType: "SupportCase", entityId: caseId,
    before, after: { title: updated.title, priority: updated.priority, version: updated.version },
    requestId: meta.requestId, ip: meta.ip, userAgent: meta.userAgent,
  });
  return { version: updated.version };
}

/** Workflow transition with authorization + history (§7). */
export async function transitionCase(
  caseId: string,
  toStatus: string,
  reason: string | undefined,
  actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string; scopeType: string }> },
  meta: RequestMeta,
) {
  const c = await db.supportCase.findFirst({ where: { id: caseId, ...caseScopeWhere(actor) } });
  if (!c) throw errors.notFound();
  const allowed = CASE_WORKFLOW[c.status] ?? [];
  if (!allowed.includes(toStatus)) {
    throw errors.business(
      `Transition ${c.status} -> ${toStatus} is not allowed by the workflow`,
      "این گذار در گردش‌کار مجاز نیست.",
    );
  }
  const requiredPermission = CASE_TRANSITION_PERMISSION[toStatus] ?? "case.update";
  if (!actor.permissions.has(requiredPermission)) {
    await audit({
      actorUserId: actor.userId, action: "access.denied", entityType: "Permission",
      entityId: requiredPermission, success: false, requestId: meta.requestId,
    });
    throw errors.permission(`Missing permission ${requiredPermission}`);
  }
  // Approval requires complete financial figures + an approved (not rejected) decision chain
  if (toStatus === "approved") {
    const latestApproval = await db.caseApproval.findFirst({ where: { caseId, decision: "approved" }, orderBy: { decidedAt: "desc" } });
    if (!latestApproval) {
      throw errors.business("An approval decision must be recorded before moving to approved", "پیش از تأیید، مصوبه‌ای ثبت نشده است.");
    }
    if (c.estimatedCostToman != null && c.estimatedCostToman >= (await approvalThresholdToman())) {
      const ceoApproved = await db.caseApproval.findFirst({
        where: { caseId, decision: "approved", level: "L2" },
      });
      if (!ceoApproved) {
        throw errors.business(
          "High-value case requires CEO (L2) approval",
          "پرونده‌های با مبلغ بالا به تأیید مدیرعامل (سطح ۲) نیاز دارند.",
        );
      }
    }
  }
  if (toStatus === "closed" && !reason) {
    throw errors.business("Closure reason required", "دلیل بستن پرونده الزامی است.");
  }

  // S7-I2: history + status update commit atomically (no torn transitions).
  await db.$transaction(async (tx) => {
    await tx.caseStatusHistory.create({ data: { caseId, fromStatus: c.status, toStatus, reason, actorId: actor.userId } });
    await tx.supportCase.update({
      where: { id: caseId },
      data: {
        status: toStatus,
        version: { increment: 1 },
        ...(toStatus === "closed" ? { closedAt: new Date(), closureReason: reason } : {}),
        ...(toStatus !== "closed" ? { closedAt: null } : {}),
      },
    });
  });
  await audit({
    actorUserId: actor.userId,
    action: `case.status.${toStatus}`,
    entityType: "SupportCase",
    entityId: caseId,
    before: { status: c.status },
    after: { status: toStatus, reason: reason ?? null },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  // Notify the primary social worker on manager-side decisions
  if (c.assignedSocialWorkerId && c.assignedSocialWorkerId !== actor.userId) {
    await notify(
      c.assignedSocialWorkerId,
      `پرونده ${c.caseNo} به مرحله «${caseStatusFa(toStatus)}» رفت`,
      reason ?? "بدون توضیح",
      { link: `/office/cases/${caseId}`, entityType: "SupportCase", entityId: caseId },
    ).catch(() => undefined);
  }
  return { status: toStatus };
}

// Assignments (§8)
export async function assignWorker(caseId: string, socialWorkerId: string, isPrimary: boolean, actor: { userId: string; permissions: Set<string> }, meta: RequestMeta) {
  if (!actor.permissions.has("case.assign")) throw errors.permission("Missing permission case.assign");
  const c = await db.supportCase.findUnique({ where: { id: caseId } });
  if (!c) throw errors.notFound();
  const membership = await db.staffMembership.findUnique({ where: { userId: socialWorkerId } });
  if (!membership || membership.status !== "active") {
    throw errors.business("Assignee must be an active staff member", "کارمند منتخب عضویت فعال ندارد.");
  }
  const existing = await db.caseAssignment.findUnique({ where: { caseId_socialWorkerId: { caseId, socialWorkerId } } });
  if (existing && !existing.unassignedAt) {
    throw errors.conflict("Worker already assigned", "این مددکار قبلاً به پرونده اختصاص یافته است.");
  }
  if (isPrimary) {
    await db.caseAssignment.updateMany({ where: { caseId, isPrimary: true, unassignedAt: null }, data: { isPrimary: false } });
  }
  if (existing) {
    await db.caseAssignment.update({ where: { id: existing.id }, data: { unassignedAt: null, isPrimary, assignedAt: new Date() } });
  } else {
    await db.caseAssignment.create({ data: { caseId, socialWorkerId, isPrimary, assignedById: actor.userId } });
  }
  await db.supportCase.update({ where: { id: caseId }, data: { assignedSocialWorkerId: c.assignedSocialWorkerId ?? socialWorkerId } });
  await audit({
    actorUserId: actor.userId, action: "case.assigned", entityType: "SupportCase", entityId: caseId,
    after: { socialWorkerId, isPrimary }, requestId: meta.requestId, ip: meta.ip,
  });
  await notify(socialWorkerId, `پرونده ${c.caseNo} به شما اختصاص یافت`, c.title, {
    link: `/office/cases/${caseId}`, entityType: "SupportCase", entityId: caseId,
  }).catch(() => undefined);
}

export async function unassignWorker(caseId: string, assignmentId: string, actor: { userId: string; permissions: Set<string> }, meta: RequestMeta) {
  if (!actor.permissions.has("case.assign")) throw errors.permission("Missing permission case.assign");
  const a = await db.caseAssignment.findUnique({ where: { id: assignmentId } });
  if (!a || a.caseId !== caseId || a.unassignedAt) throw errors.notFound();
  await db.caseAssignment.update({ where: { id: assignmentId }, data: { unassignedAt: new Date() } });
  await audit({
    actorUserId: actor.userId, action: "case.unassigned", entityType: "SupportCase", entityId: caseId,
    before: { socialWorkerId: a.socialWorkerId }, requestId: meta.requestId, ip: meta.ip,
  });
}

// Assessments (§7/§8)
export async function addAssessment(
  caseId: string,
  kind: string,
  data: { needsSummary?: string; recommendation?: string; result?: string },
  actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string; scopeType: string }> },
  meta: RequestMeta,
) {
  if (!actor.permissions.has("case.assess")) throw errors.permission("Missing permission case.assess");
  const c = await db.supportCase.findFirst({ where: { id: caseId, ...caseScopeWhere(actor) } });
  if (!c) throw errors.notFound();
  if (!["social", "document", "financial"].includes(kind)) {
    throw errors.validation("Invalid assessment kind", [{ field: "kind", rule: "enum", expected: "social|document|financial" }]);
  }
  const row = await db.caseAssessment.create({
    data: { caseId, kind, assessorId: actor.userId, needsSummary: data.needsSummary, recommendation: data.recommendation, result: data.result },
  });
  await audit({
    actorUserId: actor.userId, action: "case.assessment.recorded", entityType: "SupportCase", entityId: caseId,
    after: { kind, result: data.result ?? null }, requestId: meta.requestId, ip: meta.ip, userAgent: meta.userAgent,
  });
  return row;
}

// Approvals (SoD: approver != creator; threshold → CEO L2)
export async function recordApproval(
  caseId: string,
  decision: "approved" | "rejected",
  note: string | undefined,
  actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string }> },
  meta: RequestMeta,
) {
  if (!actor.permissions.has("case.approve")) throw errors.permission("Missing permission case.approve");
  const c = await db.supportCase.findUnique({ where: { id: caseId } });
  if (!c) throw errors.notFound();
  if (c.createdById === actor.userId) {
    throw errors.business(
      "Separation of duties: the case creator cannot approve it",
      "تفکیک وظایف: ایجادکننده پرونده نمی‌تواند آن را تأیید کند.",
    );
  }
  const threshold = await approvalThresholdToman();
  const isHighValue = c.estimatedCostToman != null && c.estimatedCostToman >= threshold;
  const isCeo = actor.roles.includes("CEO");
  const level = isHighValue ? "L2" : "L1";
  if (level === "L2" && !isCeo) {
    throw errors.business(
      "High-value case approval requires the CEO role",
      "تأیید پرونده‌های با مبلغ بالا فقط توسط مدیرعامل مجاز است.",
    );
  }
  const already = await db.caseApproval.findFirst({
    where: { caseId, level, decision: "approved" },
  });
  if (already && decision === "approved") {
    throw errors.conflict(`Level ${level} approval already recorded`, `تأیید سطح ${level} قبلاً ثبت شده است.`);
  }
  const row = await db.caseApproval.create({ data: { caseId, level, approverId: actor.userId, decision, note } });
  await audit({
    actorUserId: actor.userId, action: `case.approval.${decision}`, entityType: "SupportCase", entityId: caseId,
    after: { level, note: note ?? null }, requestId: meta.requestId, ip: meta.ip, userAgent: meta.userAgent,
  });
  return row;
}

// Tasks (follow-ups, §8)
export async function addTask(
  caseId: string,
  input: { title: string; kind?: string; dueAt: string; assignedToId?: string },
  actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string; scopeType: string }> },
  meta: RequestMeta,
) {
  if (!actor.permissions.has("case.update")) throw errors.permission("Missing permission case.update");
  const c = await db.supportCase.findFirst({ where: { id: caseId, ...caseScopeWhere(actor) } });
  if (!c) throw errors.notFound();
  const t = await db.caseTask.create({
    data: {
      caseId,
      title: input.title.trim(),
      kind: input.kind ?? "follow_up",
      dueAt: new Date(input.dueAt),
      assignedToId: input.assignedToId ?? actor.userId,
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "case.task.added", entityType: "SupportCase", entityId: caseId,
    after: { title: t.title, dueAt: t.dueAt.toISOString() }, requestId: meta.requestId, ip: meta.ip,
  });
  return t;
}

export async function completeTask(taskId: string, actor: { userId: string; permissions: Set<string> }, meta: RequestMeta) {
  if (!actor.permissions.has("case.update")) throw errors.permission("Missing permission case.update");
  const t = await db.caseTask.findUnique({ where: { id: taskId } });
  if (!t) throw errors.notFound();
  if (t.status !== "open") throw errors.business("Task not open", "این کار در وضعیت باز نیست.");
  await db.caseTask.update({ where: { id: taskId }, data: { status: "done", doneAt: new Date() } });
  await audit({
    actorUserId: actor.userId, action: "case.task.completed", entityType: "CaseTask", entityId: taskId,
    requestId: meta.requestId, ip: meta.ip,
  });
}

/** Overdue open tasks (alerts, §8) — scoped to the actor. */
export async function overdueTasks(actor: { userId: string; roles: Array<{ code: string; scopeType: string }> }, take = 20) {
  const scope = caseScopeWhere(actor);
  return db.caseTask.findMany({
    where: { status: "open", dueAt: { lt: new Date() }, theCase: scope },
    include: { theCase: { select: { caseNo: true, title: true, priority: true } } },
    orderBy: { dueAt: "asc" },
    take,
  });
}

// Assistance (paid amounts; ledger arrives Stage 4)
export async function proposeAssistance(
  caseId: string,
  input: { kind: string; description?: string; amountToman?: number },
  actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string; scopeType: string }> },
  meta: RequestMeta,
) {
  if (!actor.permissions.has("assistance.propose")) throw errors.permission("Missing permission assistance.propose");
  const c = await db.supportCase.findFirst({ where: { id: caseId, ...caseScopeWhere(actor) } });
  if (!c) throw errors.notFound();
  if (!["cash", "goods", "service"].includes(input.kind)) {
    throw errors.validation("Invalid assistance kind", [{ field: "kind", rule: "enum", expected: "cash|goods|service" }]);
  }
  const a = await db.assistance.create({
    data: { caseId, kind: input.kind, description: input.description, amountToman: input.amountToman, proposedById: actor.userId },
  });
  await audit({
    actorUserId: actor.userId, action: "assistance.proposed", entityType: "SupportCase", entityId: caseId,
    after: { assistanceId: a.id, kind: input.kind, amountToman: input.amountToman ?? null },
    requestId: meta.requestId, ip: meta.ip,
  });
  return a;
}

export async function decideAssistance(
  assistanceId: string,
  action: "approve" | "disburse",
  actor: { userId: string; permissions: Set<string> },
  meta: RequestMeta,
) {
  const a = await db.assistance.findUnique({ where: { id: assistanceId } });
  if (!a) throw errors.notFound();
  if (!actor.permissions.has("assistance.approve")) throw errors.permission("Missing permission assistance.approve");
  if (action === "approve") {
    if (a.status !== "proposed") throw errors.business("Assistance not in proposed state", "این پیشنهاد در وضعیت قابل تأیید نیست.");
    if (a.proposedById === actor.userId) {
      throw errors.business(
        "Separation of duties: the proposer cannot approve the assistance",
        "تفکیک وظایف: پیشنهاددهنده نمی‌تواند همان کمک را تأیید کند.",
      );
    }
    await db.assistance.update({ where: { id: assistanceId }, data: { status: "approved", approvedById: actor.userId, approvedAt: new Date() } });
  } else {
    if (a.status !== "approved") throw errors.business("Assistance not approved yet", "ابتدا کمک باید تأیید شود.");
    await db.assistance.update({ where: { id: assistanceId }, data: { status: "disbursed", disbursedAt: new Date() } });
    // Recompute paid amount on the case (single source of truth = Σ disbursed)
    const agg = await db.assistance.aggregate({ where: { caseId: a.caseId, status: "disbursed" }, _sum: { amountToman: true } });
    await db.supportCase.update({ where: { id: a.caseId }, data: { paidAmountToman: recomputePaid(agg) } });
  }
  await audit({
    actorUserId: actor.userId, action: `assistance.${action}d`, entityType: "Assistance", entityId: assistanceId,
    after: { amountToman: a.amountToman }, requestId: meta.requestId, ip: meta.ip,
  });
}

/** Escalation of urgent cases (§8): priority → urgent + manager notifications. */
export async function escalateCase(caseId: string, actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string; scopeType: string }> }, meta: RequestMeta) {
  if (!actor.permissions.has("case.update")) throw errors.permission("Missing permission case.update");
  const c = await db.supportCase.findFirst({ where: { id: caseId, ...caseScopeWhere(actor) } });
  if (!c) throw errors.notFound();
  await db.supportCase.update({ where: { id: caseId }, data: { priority: "urgent" } });
  const managers = await db.user.findMany({
    where: {
      status: "active",
      userRoles: { some: { role: { code: "SOCIAL_WORK_MANAGER" }, validTo: null } },
    },
    select: { id: true },
  });
  for (const m of managers) {
    await notify(m.id, `ارجاع پرونده فوری: ${c.caseNo}`, c.title, {
      link: `/office/cases/${caseId}`, entityType: "SupportCase", entityId: caseId,
    }).catch(() => undefined);
  }
  await audit({
    actorUserId: actor.userId, action: "case.escalated", entityType: "SupportCase", entityId: caseId,
    after: { priority: "urgent", notifiedManagers: managers.length }, requestId: meta.requestId, ip: meta.ip,
  });
}
