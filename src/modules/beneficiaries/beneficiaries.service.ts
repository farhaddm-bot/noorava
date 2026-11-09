/**
 * Beneficiary service (Stage 2 §3, §5) — the technical entity is `Beneficiary`,
 * the UI term is «همراه نور» (never مددجو). Configurable lifecycle statuses
 * with authorized transitions + append-only history. P3 fields are masked by
 * the caller (see sensitive.ts).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextBeneficiaryCode } from "@/modules/codes";
import { maskBeneficiary, BENEFICIARY_P3_FIELDS } from "@/lib/sensitive";

export const BENEFICIARY_STATUSES = [
  "registered", "pending_verification", "under_assessment", "approved",
  "active", "suspended", "closed", "rejected",
] as const;
export type BeneficiaryStatus = (typeof BENEFICIARY_STATUSES)[number];

/** Configurable lifecycle (§5): to → required permission. */
export const BENEFICIARY_TRANSITIONS: Record<string, Record<string, string>> = {
  registered: { pending_verification: "beneficiary.approve", under_assessment: "beneficiary.update", rejected: "beneficiary.archive" },
  pending_verification: { under_assessment: "beneficiary.update", approved: "beneficiary.approve", rejected: "beneficiary.archive" },
  under_assessment: { approved: "beneficiary.approve", pending_verification: "beneficiary.update", rejected: "beneficiary.archive" },
  approved: { active: "beneficiary.approve", rejected: "beneficiary.archive" },
  active: { suspended: "beneficiary.update", closed: "beneficiary.archive" },
  suspended: { active: "beneficiary.approve", closed: "beneficiary.archive" },
  closed: { active: "beneficiary.approve" }, // reopen
  rejected: { under_assessment: "beneficiary.approve" }, // reconsider
};

const STATUS_FA: Record<string, string> = {
  registered: "ثبت‌شده", pending_verification: "در انتظار تأیید هویت", under_assessment: "در حال ارزیابی",
  approved: "تأییدشده", active: "فعال", suspended: "به‌صورت موقت تعلیق", closed: "بسته‌شده", rejected: "ردشده",
};
export function beneficiaryStatusFa(s: string): string {
  return STATUS_FA[s] ?? s;
}

// ---------------------------------------------------------------------------
// Scope: social workers see only their assigned/default beneficiaries unless
// their role scope is global/department.
// ---------------------------------------------------------------------------
export function beneficiaryScopeWhere(actor: { permissions: Set<string>; roles: Array<{ code: string; scopeType: string; scopeId: string }>; userId: string }) {
  const grantorRoles = actor.roles.filter((r) => {
    void r;
    return true;
  });
  const hasGlobal = actor.roles.some((r) => r.scopeType === "global" && ["SUPER_ADMIN", "CEO", "SOCIAL_WORK_MANAGER", "OPERATIONS_MANAGER", "AUDITOR"].includes(r.code));
  if (hasGlobal) return {};
  const isPlainWorker = actor.roles.some((r) => r.code === "SOCIAL_WORKER") && !hasGlobal;
  if (isPlainWorker) {
    return {
      OR: [
        { caseWorkerDefaultId: actor.userId },
        { cases: { some: { assignments: { some: { socialWorkerId: actor.userId, unassignedAt: null } } } } },
      ],
    };
  }
  void grantorRoles;
  return {};
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listBeneficiaries(
  actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }>; permissions: Set<string> },
  opts: { q?: string; status?: string; page: number; pageSize: number },
  canSeeSensitive: boolean,
) {
  const where = {
    deletedAt: null,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q
      ? {
          person: {
            OR: [
              { firstName: { contains: opts.q } },
              { lastName: { contains: opts.q } },
              { phone: { contains: opts.q } },
              { nationalId: { contains: opts.q } },
            ],
          },
        }
      : {}),
    ...beneficiaryScopeWhere(actor),
  };
  const [total, rows] = await Promise.all([
    db.beneficiary.count({ where }),
    db.beneficiary.findMany({
      where,
      include: {
        person: { select: { id: true, firstName: true, lastName: true, phone: true, nationalId: true } },
        household: { select: { id: true, nameFa: true } },
      },
      orderBy: { updatedAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    total,
    rows: rows.map((b) => ({
      id: b.id,
      beneficiaryCode: b.beneficiaryCode,
      status: b.status,
      statusFa: beneficiaryStatusFa(b.status),
      name: `${b.person.firstName} ${b.person.lastName}`,
      personId: b.personId,
      phone: b.person.phone,
      nationalId: canSeeSensitive ? b.person.nationalId : null,
      householdNameFa: b.household?.nameFa ?? null,
      monthlyIncomeToman: b.monthlyIncomeToman,
      intakeAt: b.intakeAt,
      updatedAt: b.updatedAt,
    })),
  };
}

export async function getBeneficiary(
  beneficiaryId: string,
  actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }>; permissions: Set<string> },
  canSeeSensitive: boolean,
) {
  const b = await db.beneficiary.findFirst({
    where: { id: beneficiaryId, deletedAt: null, ...beneficiaryScopeWhere(actor) },
    include: {
      person: true,
      household: { include: { members: { where: { endedAt: null }, include: { person: { select: { id: true, firstName: true, lastName: true, phone: true } } } } } },
      statusHistory: { orderBy: { at: "desc" }, take: 30 },
      documents: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
      cases: { where: { status: { notIn: [] } }, orderBy: { openedAt: "desc" }, select: { id: true, caseNo: true, title: true, status: true, priority: true, categoryCode: true, openedAt: true } },
    },
  });
  if (!b) throw errors.notFound();
  const raw = {
    id: b.id,
    beneficiaryCode: b.beneficiaryCode,
    status: b.status,
    statusFa: beneficiaryStatusFa(b.status),
    intakeAt: b.intakeAt,
    caseWorkerDefaultId: b.caseWorkerDefaultId,
    householdId: b.householdId,
    employmentStatus: b.employmentStatus,
    employerName: b.employerName,
    monthlyIncomeToman: b.monthlyIncomeToman,
    monthlyExpenseToman: b.monthlyExpenseToman,
    housingStatus: b.housingStatus,
    housingNotes: b.housingNotes,
    educationLevel: b.educationLevel,
    educationNotes: b.educationNotes,
    healthStatus: b.healthStatus,
    healthNotes: b.healthNotes,
    socialCircumstances: b.socialCircumstances,
    economicCircumstances: b.economicCircumstances,
    skills: b.skills,
    existingSupportSources: b.existingSupportSources,
    needsSummary: b.needsSummary,
    version: b.version,
    person: {
      id: b.person.id,
      firstName: b.person.firstName,
      lastName: b.person.lastName,
      phone: b.person.phone,
      email: b.person.email,
      address: b.person.address,
      nationalId: canSeeSensitive ? b.person.nationalId : null,
      verificationStatus: b.person.verificationStatus,
      preferredChannel: b.person.preferredChannel,
      birthDate: b.person.birthDate,
    },
    household: b.household
      ? {
          id: b.household.id,
          nameFa: b.household.nameFa,
          members: b.household.members.map((m) => ({
            personId: m.personId, name: `${m.person.firstName} ${m.person.lastName}`, relation: m.relation, isHead: m.isHead,
          })),
        }
      : null,
    statusHistory: b.statusHistory.map((h) => ({ id: h.id, from: h.fromStatus, to: h.toStatus, reason: h.reason, actorId: h.actorId, at: h.at })),
    documents: b.documents.map((d) => ({ id: d.id, kind: d.kind, mimeType: d.mimeType, sizeBytes: d.sizeBytes, createdAt: d.createdAt })),
    cases: b.cases,
    allowedTransitions: Object.keys(BENEFICIARY_TRANSITIONS[b.status] ?? {}),
  };
  const masked = maskBeneficiary(raw, canSeeSensitive);
  return masked;
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
export interface BeneficiaryInput {
  personId?: string;
  newPerson?: {
    firstName: string; lastName: string; nationalId?: string; phone?: string; email?: string; address?: string;
  };
  employmentStatus?: string;
  employerName?: string;
  monthlyIncomeToman?: number;
  monthlyExpenseToman?: number;
  housingStatus?: string;
  housingNotes?: string;
  educationLevel?: string;
  educationNotes?: string;
  healthStatus?: string;
  healthNotes?: string;
  socialCircumstances?: string;
  economicCircumstances?: string;
  skills?: string;
  existingSupportSources?: string;
  needsSummary?: string;
  caseWorkerDefaultId?: string;
  householdId?: string;
}

export async function registerBeneficiary(
  input: BeneficiaryInput,
  actorId: string,
  meta: RequestMeta,
): Promise<{ beneficiaryId: string }> {
  let personId = input.personId;
  if (!personId && input.newPerson) {
    // Reuse an existing person when nationalId/phone match (no duplicates)
    const existing = input.newPerson.nationalId
      ? await db.person.findUnique({ where: { nationalId: input.newPerson.nationalId } })
      : input.newPerson.phone
        ? await db.person.findUnique({ where: { phone: input.newPerson.phone } })
        : null;
    if (existing && !existing.deletedAt) {
      personId = existing.id;
    } else {
      const person = await db.person.create({
        data: {
          ...input.newPerson,
          dedupKey: `person:${crypto.randomUUID()}`,
          registrationSource: "office",
          relations: { create: [{ kind: "beneficiary" }] },
        },
      });
      personId = person.id;
    }
  }
  if (!personId) throw errors.validation("personId or newPerson required");
  const person = await db.person.findUnique({ where: { id: personId } });
  if (!person || person.deletedAt) throw errors.notFound("Person not found");
  if (await db.beneficiary.findUnique({ where: { personId } })) {
    throw errors.conflict("Person already has a beneficiary record", "این شخص از قبل «همراه نور» ثبت شده است.");
  }
  if (input.householdId) {
    const h = await db.household.findUnique({ where: { id: input.householdId } });
    if (!h || h.deletedAt) throw errors.notFound("Household not found");
  }

  const beneficiary = await db.beneficiary.create({
    data: {
      personId,
      beneficiaryCode: await nextBeneficiaryCode(),
      status: "registered",
      caseWorkerDefaultId: input.caseWorkerDefaultId,
      householdId: input.householdId,
      employmentStatus: input.employmentStatus,
      employerName: input.employerName,
      monthlyIncomeToman: input.monthlyIncomeToman,
      monthlyExpenseToman: input.monthlyExpenseToman,
      housingStatus: input.housingStatus,
      housingNotes: input.housingNotes,
      educationLevel: input.educationLevel,
      educationNotes: input.educationNotes,
      healthStatus: input.healthStatus,
      healthNotes: input.healthNotes,
      socialCircumstances: input.socialCircumstances,
      economicCircumstances: input.economicCircumstances,
      skills: input.skills,
      existingSupportSources: input.existingSupportSources,
      needsSummary: input.needsSummary,
    },
  });
  // Ensure the person carries the beneficiary relation marker
  await db.personRelation.upsert({
    where: { personId_kind: { personId, kind: "beneficiary" } },
    create: { personId, kind: "beneficiary" },
    update: {},
  });
  await db.beneficiaryStatusHistory.create({
    data: { beneficiaryId: beneficiary.id, fromStatus: "", toStatus: "registered", reason: "ثبت‌نام اولیه", actorId },
  });
  await audit({
    actorUserId: actorId,
    action: "beneficiary.registered",
    entityType: "Beneficiary",
    entityId: beneficiary.id,
    after: { beneficiaryCode: beneficiary.beneficiaryCode, personId },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { beneficiaryId: beneficiary.id };
}

export async function updateBeneficiaryProfile(
  beneficiaryId: string,
  actor: { userId: string; roles: Array<{ code: string; scopeType: string }>; permissions: Set<string> },
  input: Partial<BeneficiaryInput> & { version: number },
  meta: RequestMeta,
) {
  const b = await db.beneficiary.findFirst({ where: { id: beneficiaryId, deletedAt: null, ...beneficiaryScopeWhere(actor) } });
  if (!b) throw errors.notFound();
  if (b.version !== input.version) {
    throw errors.conflict("Profile changed by someone else", "اطلاعات توسط کاربر دیگری تغییر کرده است. صفحه را تازه‌سازی کنید.");
  }
  const before: Record<string, unknown> = {};
  for (const f of [...BENEFICIARY_P3_FIELDS, "employmentStatus", "monthlyIncomeToman", "housingStatus", "educationLevel", "skills", "existingSupportSources", "caseWorkerDefaultId", "householdId"]) {
    before[f] = (b as unknown as Record<string, unknown>)[f];
  }
  const updated = await db.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      employmentStatus: input.employmentStatus,
      employerName: input.employerName,
      monthlyIncomeToman: input.monthlyIncomeToman,
      monthlyExpenseToman: input.monthlyExpenseToman,
      housingStatus: input.housingStatus,
      housingNotes: input.housingNotes,
      educationLevel: input.educationLevel,
      educationNotes: input.educationNotes,
      healthStatus: input.healthStatus,
      healthNotes: input.healthNotes,
      socialCircumstances: input.socialCircumstances,
      economicCircumstances: input.economicCircumstances,
      skills: input.skills,
      existingSupportSources: input.existingSupportSources,
      needsSummary: input.needsSummary,
      caseWorkerDefaultId: input.caseWorkerDefaultId,
      householdId: input.householdId,
      version: { increment: 1 },
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "beneficiary.updated",
    entityType: "Beneficiary",
    entityId: beneficiaryId,
    before,
    after: { version: updated.version },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { version: updated.version };
}

/** Authorized status transition with history (§5). */
export async function transitionBeneficiary(
  beneficiaryId: string,
  toStatus: string,
  reason: string | undefined,
  actor: { userId: string; permissions: Set<string>; roles: Array<{ code: string; scopeType: string }> },
  meta: RequestMeta,
) {
  const b = await db.beneficiary.findFirst({ where: { id: beneficiaryId, deletedAt: null, ...beneficiaryScopeWhere(actor) } });
  if (!b) throw errors.notFound();
  const allowed = BENEFICIARY_TRANSITIONS[b.status] ?? {};
  const requiredPermission = allowed[toStatus];
  if (!requiredPermission) {
    throw errors.business(
      `Transition ${b.status} -> ${toStatus} is not allowed`,
      "این تغییر وضعیت برای مرحله فعلی مجاز نیست.",
    );
  }
  if (!actor.permissions.has(requiredPermission)) {
    await audit({
      actorUserId: actor.userId,
      action: "access.denied",
      entityType: "Permission",
      entityId: requiredPermission,
      success: false,
      requestId: meta.requestId,
    });
    throw errors.permission(`Missing permission ${requiredPermission}`);
  }
  // S7-I2: history + status update commit atomically (no torn transitions).
  await db.$transaction(async (tx) => {
    await tx.beneficiaryStatusHistory.create({
      data: { beneficiaryId, fromStatus: b.status, toStatus, reason, actorId: actor.userId },
    });
    await tx.beneficiary.update({
      where: { id: beneficiaryId },
      data: { status: toStatus, ...(toStatus === "closed" || toStatus === "rejected" ? {} : {}) },
    });
  });
  await audit({
    actorUserId: actor.userId,
    action: `beneficiary.status.${toStatus}`,
    entityType: "Beneficiary",
    entityId: beneficiaryId,
    before: { status: b.status },
    after: { status: toStatus, reason: reason ?? null },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { status: toStatus };
}

export async function addBeneficiaryDocument(
  beneficiaryId: string,
  doc: { kind: string; storagePath: string; mimeType: string; sizeBytes: number; checksum: string },
  actorId: string,
  meta: RequestMeta,
) {
  const b = await db.beneficiary.findUnique({ where: { id: beneficiaryId } });
  if (!b || b.deletedAt) throw errors.notFound();
  const row = await db.beneficiaryDocument.create({ data: { beneficiaryId, ...doc, uploadedById: actorId } });
  await audit({
    actorUserId: actorId, action: "beneficiary.document.uploaded", entityType: "BeneficiaryDocument",
    entityId: row.id, after: { kind: doc.kind, sizeBytes: doc.sizeBytes }, requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function getBeneficiaryDocument(beneficiaryId: string, docId: string) {
  const d = await db.beneficiaryDocument.findFirst({
    where: { id: docId, beneficiaryId, deletedAt: null, archivedAt: null },
  });
  if (!d) throw errors.notFound("Document not found");
  return d;
}
