/**
 * Auditor portal findings (Stage 5 §10) — auditors are READ-ONLY over all
 * financial records (enforced by role permissions: no finance.*.create /
 * approve / manage perms) but may record findings and export permitted
 * reports. Finance acknowledges/resolves/closes findings.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextFindingNo } from "@/modules/codes";
import type { RequestMeta } from "@/modules/identity/auth.service";

export interface CreateFindingInput {
  severity: string;
  subjectType: string;
  subjectId?: string;
  refNo?: string;
  titleFa: string;
  detailFa: string;
}

export async function createFinding(input: CreateFindingInput, actor: { userId: string }, meta: RequestMeta) {
  const findingNo = await nextFindingNo();
  const row = await db.auditFinding.create({
    data: {
      findingNo,
      severity: input.severity,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      refNo: input.refNo,
      titleFa: input.titleFa,
      detailFa: input.detailFa,
      status: "open",
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "audit.finding.created",
    entityType: "AuditFinding",
    entityId: row.id,
    after: { findingNo, severity: input.severity, subjectType: input.subjectType, subjectId: input.subjectId },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function actOnFinding(id: string, action: "acknowledge" | "resolve" | "close", note: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const finding = await db.auditFinding.findUnique({ where: { id } });
  if (!finding) throw errors.notFound("Finding not found");
  const allowed: Record<string, string> = { open: "acknowledged", acknowledged: "resolved", resolved: "closed" };
  const target = allowed[action === "acknowledge" ? "open" : action === "resolve" ? "acknowledged" : "resolved"];
  if (finding.status !== (action === "acknowledge" ? "open" : action === "resolve" ? "acknowledged" : "resolved")) {
    throw errors.business(`Illegal transition ${finding.status} via ${action}`, "انتقال وضعیت یافتهٔ حسابرسی معتبر نیست.");
  }
  void allowed;
  const patch: Record<string, unknown> = { status: target, respondedById: actor.userId };
  if (note) patch.responseNote = note;
  if (action === "resolve") patch.resolvedAt = new Date();
  if (action === "close") { patch.closedById = actor.userId; patch.closedAt = new Date(); }
  const row = await db.auditFinding.update({ where: { id }, data: patch });
  await audit({
    actorUserId: actor.userId,
    action: `audit.finding.${action}`,
    entityType: "AuditFinding",
    entityId: id,
    before: { status: finding.status },
    after: { status: target, note },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function listFindings(status?: string) {
  return db.auditFinding.findMany({
    ...(status ? { where: { status } } : {}),
    orderBy: { createdAt: "desc" },
    take: 200,
  });
}

/**
 * Read-only inspection feed for the auditor portal: transactions, approvals,
 * allocations, disbursements, reconciliation state — without any mutating
 * surface. Auditors never receive write permissions (checked by RBAC); this
 * endpoint additionally refuses any POSTs by design (route-level).
 */
export async function auditorOverview() {
  const [pendingTxns, postedTxns, disbursements, allocations, recon, snapshots, findings] = await Promise.all([
    db.financialTransaction.findMany({ where: { status: { in: ["pending_approval", "approved", "posted"] } }, orderBy: { date: "desc" }, take: 60, include: { approvals: { select: { level: true, decision: true, approverUserId: true } }, entries: { select: { debitToman: true, creditToman: true } } } }),
    db.financialTransaction.count({ where: { status: "posted" } }),
    db.supportDisbursement.findMany({ where: { status: { in: ["pending_approval", "approved", "paid"] } }, orderBy: { createdAt: "desc" }, take: 40, include: { theCase: { select: { caseNo: true } } } }),
    db.donationAllocation.findMany({ orderBy: { createdAt: "desc" }, take: 40, include: { donation: { select: { donationNo: true, restriction: true } } } }),
    db.bankStatementLine.groupBy({ by: ["status"], _count: true }),
    db.transparencySnapshot.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { snapshotNo: true, status: true, version: true, publishedAt: true, periodStart: true, periodEnd: true } }),
    db.auditFinding.count({ where: { status: { in: ["open", "acknowledged"] } } }),
  ]);
  const balanced = postedTxns === 0 || (await db.ledgerEntry.aggregate({ _sum: { debitToman: true, creditToman: true } }));
  void balanced;
  return {
    transactions: pendingTxns,
    postedCount: postedTxns,
    disbursements,
    allocations,
    reconciliation: recon.map((r) => ({ status: r.status, count: r._count })),
    snapshots,
    openFindings: findings,
  };
}
