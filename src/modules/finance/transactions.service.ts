/**
 * Core accounting engine (Stage 5 §1–4).
 *
 * Concepts stay SEPARATE (owner mandate): a PaymentTransaction is a gateway
 * attempt, a Donation is a gift, an Allocation is funding permission — none of
 * them IS an accounting entry. The double-entry ledger below records their
 * financial effect with traceable references (refType/refId/refNo snapshot).
 *
 * Money: integer Toman only. Posting rules:
 *  - every transaction carries ≥2 balanced lines (Σ debit == Σ credit);
 *  - posting is atomic (transaction) and validated against the account tree;
 *  - posted transactions are immutable — corrections are reversal txns;
 *  - approval policy is configurable via SystemSetting `finance.approval_policy`
 *    with thresholds; the creator can never approve their own transaction (SoD);
 *  - posting into a closed accounting period is rejected.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextTxnNo } from "@/modules/codes";
import type { RequestMeta } from "@/modules/identity/auth.service";
import type { Prisma } from "@prisma/client";

export const TXN_STATUSES = ["draft", "pending_approval", "approved", "posted", "rejected", "reversed"] as const;
export const CLASSIFICATIONS = ["asset", "liability", "equity", "income", "expense"] as const;

// ---------------------------------------------------------------------------
// Approval policy (configurable thresholds — SystemSetting)
// ---------------------------------------------------------------------------
export interface ApprovalRule {
  /** Applies to amounts ≤ maxToman (null = the catch-all highest band). */
  maxToman: number | null;
  /** Number of distinct approvers required. */
  levels: number;
  /** Requires at least one approval by a CEO-role user. */
  requiresCeo?: boolean;
}

export const DEFAULT_APPROVAL_POLICY: ApprovalRule[] = [
  { maxToman: 50_000_000, levels: 1 },
  { maxToman: 200_000_000, levels: 2 },
  { maxToman: null, levels: 2, requiresCeo: true },
];

/** Kinds whose adjustments are sensitive: always at least 2 approvers. */
export const SENSITIVE_KINDS = ["adjustment", "refund"];

export async function approvalPolicy(): Promise<ApprovalRule[]> {
  const row = await db.systemSetting.findUnique({ where: { key: "finance.approval_policy" } });
  if (!row) return DEFAULT_APPROVAL_POLICY;
  try {
    const parsed = JSON.parse(row.valueJson) as ApprovalRule[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_APPROVAL_POLICY;
    return parsed;
  } catch {
    return DEFAULT_APPROVAL_POLICY;
  }
}

/** Resolves the required distinct-approver count for a transaction shape. */
export function requiredApprovals(
  amountToman: number,
  kind: string,
  policy: ApprovalRule[],
): { levels: number; requiresCeo: boolean } {
  const band =
    policy.find((r) => r.maxToman !== null && amountToman <= r.maxToman) ??
    policy.find((r) => r.maxToman === null) ??
    DEFAULT_APPROVAL_POLICY[DEFAULT_APPROVAL_POLICY.length - 1]!;
  const sensitive = SENSITIVE_KINDS.includes(kind);
  return {
    levels: Math.max(band.levels, sensitive ? 2 : 1),
    requiresCeo: Boolean(band.requiresCeo),
  };
}

// ---------------------------------------------------------------------------
// Chart of accounts
// ---------------------------------------------------------------------------
export async function accountByCode(code: string) {
  return db.financeAccount.findUnique({ where: { code } });
}

export async function listAccountsTree() {
  const accounts = await db.financeAccount.findMany({
    where: { deletedAt: null },
    orderBy: { code: "asc" },
    include: { bankAccount: { select: { id: true, labelFa: true, bankName: true } } },
  });
  const balances = await db.ledgerEntry.groupBy({
    by: ["accountId"],
    _sum: { debitToman: true, creditToman: true },
  });
  const byAccount = new Map(balances.map((b) => [b.accountId, b._sum]));
  // ancestor roll-up: balances of parents include their subtree
  const nodes = accounts.map((a) => {
    const sum = byAccount.get(a.id);
    return {
      ...a,
      postedDebitToman: sum?.debitToman ?? 0,
      postedCreditToman: sum?.creditToman ?? 0,
      children: [] as typeof accounts,
    };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const roots: typeof nodes = [];
  for (const n of nodes) {
    if (n.parentAccountId && byId.has(n.parentAccountId)) byId.get(n.parentAccountId)!.children.push(n);
    else roots.push(n);
  }
  return roots;
}

export interface CreateAccountInput {
  code: string;
  nameFa: string;
  classification: string;
  normalSide: string;
  kind: string;
  parentCode?: string;
  bankAccountId?: string;
  description?: string;
}

export async function createAccount(input: CreateAccountInput, actor: { userId: string }, meta: RequestMeta) {
  const parent = input.parentCode ? await accountByCode(input.parentCode) : null;
  if (input.parentCode && !parent) throw errors.notFound("Parent account not found");
  if (parent && !parent.isPostable === false) {
    // parents may hold children; postability is independent of parenthood
  }
  if (input.bankAccountId) {
    const bank = await db.bankAccount.findUnique({ where: { id: input.bankAccountId } });
    if (!bank) throw errors.notFound("Bank account not found");
    if (input.classification !== "asset" || !["bank", "cash"].includes(input.kind)) {
      throw errors.business("A bank-linked account must be an asset of kind bank/cash", "حساب متصل به بانک باید از دارایی‌های بانک/نقد باشد.");
    }
  }
  const duplicate = await db.financeAccount.findUnique({ where: { code: input.code } });
  if (duplicate) throw errors.conflict("Account code already exists", "کد حساب تکراری است.");
  if (parent && parent.classification !== input.classification) {
    throw errors.business("Child account must match the parent classification", "طبقهٔ حساب فرزند باید با والد یکسان باشد.");
  }
  const row = await db.financeAccount.create({
    data: {
      code: input.code,
      nameFa: input.nameFa,
      classification: input.classification,
      normalSide: input.normalSide,
      kind: input.kind,
      parentAccountId: parent?.id ?? null,
      bankAccountId: input.bankAccountId ?? null,
      description: input.description,
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.account.created",
    entityType: "FinanceAccount",
    entityId: row.id,
    after: { code: row.code, nameFa: row.nameFa, classification: row.classification },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function updateAccount(id: string, patch: { nameFa?: string; description?: string; status?: string }, actor: { userId: string }, meta: RequestMeta) {
  const existing = await db.financeAccount.findUnique({ where: { id } });
  if (!existing || existing.deletedAt) throw errors.notFound("Account not found");
  if (patch.status === "archived") {
    const hasChildren = await db.financeAccount.count({ where: { parentAccountId: id, deletedAt: null } });
    if (hasChildren) throw errors.business("Archive child accounts first", "ابتدا حساب‌های فرزند را بایگانی کنید.");
  }
  const row = await db.financeAccount.update({
    where: { id },
    data: {
      ...(patch.nameFa ? { nameFa: patch.nameFa } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.status ? { status: patch.status } : {}),
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.account.updated",
    entityType: "FinanceAccount",
    entityId: id,
    before: { nameFa: existing.nameFa, status: existing.status },
    after: patch,
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

// ---------------------------------------------------------------------------
// Accounting periods & closing
// ---------------------------------------------------------------------------
function dayStart(v: string | Date): Date {
  const d = typeof v === "string" ? new Date(v.length === 10 ? `${v}T00:00:00.000Z` : v) : v;
  return d;
}

export async function listPeriods() {
  return db.accountingPeriod.findMany({ orderBy: { startDate: "desc" } });
}

export async function createPeriod(input: { nameFa: string; startDate: string; endDate: string }, actor: { userId: string }, meta: RequestMeta) {
  const start = dayStart(input.startDate);
  const end = dayStart(input.endDate);
  if (!(start < end)) throw errors.validation("Period end must be after start");
  const overlap = await db.accountingPeriod.findFirst({
    where: { startDate: { lt: end }, endDate: { gt: start } },
  });
  if (overlap) throw errors.conflict("Period overlaps an existing period", "دورهٔ مالی با دورهٔ موجود هم‌پوشانی دارد.");
  const row = await db.accountingPeriod.create({
    data: { nameFa: input.nameFa, startDate: start, endDate: end },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.period.created",
    entityType: "AccountingPeriod",
    entityId: row.id,
    after: { nameFa: row.nameFa, startDate: start, endDate: end },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

/** The period containing `date` (must exist and not be closed for posting). */
export async function periodForDate(date: Date, { allowClosed = false } = {}) {
  const p = await db.accountingPeriod.findFirst({
    where: { startDate: { lte: date }, endDate: { gte: date } },
    orderBy: { startDate: "desc" },
  });
  if (!p) return null;
  if (!allowClosed && p.status === "closed") return { ...p, closed: true as const };
  return p;
}

/** Closing procedure: validate, then close. Blocks further postings in range. */
export async function closePeriod(periodId: string, actor: { userId: string }, meta: RequestMeta) {
  const period = await db.accountingPeriod.findUnique({ where: { id: periodId } });
  if (!period) throw errors.notFound("Period not found");
  if (period.status === "closed") throw errors.business("Period already closed", "این دورهٔ مالی بسته شده است.");

  // Closing validation 1: no un-posted transactions inside the period window.
  const unposted = await db.financialTransaction.count({
    where: { date: { gte: period.startDate, lte: period.endDate }, status: { in: ["draft", "pending_approval", "approved"] } },
  });
  if (unposted > 0) {
    throw errors.business(
      `${unposted} transaction(s) are not posted inside this period`,
      `${unposted} تراکنش پردازش‌نشده در این دوره وجود دارد؛ ابتدا آن‌ها را نهایی کنید.`,
    );
  }
  // Closing validation 2: global double-entry integrity (Σ debit == Σ credit).
  const sums = await db.ledgerEntry.aggregate({ _sum: { debitToman: true, creditToman: true } });
  const debit = sums._sum.debitToman ?? 0;
  const credit = sums._sum.creditToman ?? 0;
  if (debit !== credit) {
    throw errors.business(
      `Ledger is unbalanced: debit ${debit} != credit ${credit}`,
      "دفتر کل متوازن نیست؛ بدهکار و بستانکار برابر نیستند.",
    );
  }

  const row = await db.accountingPeriod.update({
    where: { id: periodId },
    data: { status: "closed", closedById: actor.userId, closedAt: new Date() },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.period.closed",
    entityType: "AccountingPeriod",
    entityId: periodId,
    after: { nameFa: period.nameFa, debitToman: debit, creditToman: credit },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

// ---------------------------------------------------------------------------
// Transaction lifecycle: create → submit → approve(s) → posted → (reverse)
// ---------------------------------------------------------------------------
export interface TxnLineInput {
  accountCode: string;
  debitToman: number;
  creditToman: number;
  memo?: string;
}

export interface CreateTxnInput {
  kind: string;
  date: string;
  description: string;
  sourceLabel?: string;
  destinationLabel?: string;
  category?: string;
  refType?: string;
  refId?: string;
  periodId?: string;
  lines: TxnLineInput[];
}

/** Balance check helper (exported for tests). */
export function linesBalanced(lines: Array<{ debitToman: number; creditToman: number }>): boolean {
  const d = lines.reduce((s, l) => s + l.debitToman, 0);
  const c = lines.reduce((s, l) => s + l.creditToman, 0);
  return d > 0 && d === c;
}

/** Whether `date` falls in a closed period. */
export async function assertDatePostable(date: Date) {
  const p = await periodForDate(date);
  if (p && "closed" in p && p.closed) {
    throw errors.business("The transaction date falls in a closed accounting period", "تاریخ تراکنش در دورهٔ مالی بسته‌شده است.");
  }
}

export async function createTransaction(input: CreateTxnInput, actor: { userId: string }, meta: RequestMeta, opts: { autoSubmit?: boolean } = {}) {
  if (!linesBalanced(input.lines)) {
    throw errors.business("Debit and credit totals must be equal and positive", "جمع بدهکار و بستانکار باید برابر و بزرگ‌تر از صفر باشد.");
  }
  if (input.kind === "disbursement") {
    throw errors.business("Disbursements are created through the disbursement console", "پرداخت حمایتی از کنسول پرداخت‌ها ثبت می‌شود.");
  }
  const date = dayStart(input.date);
  await assertDatePostable(date);

  const codes = [...new Set(input.lines.map((l) => l.accountCode))];
  const accounts = await db.financeAccount.findMany({ where: { code: { in: codes }, deletedAt: null } });
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  for (const code of codes) {
    const acc = byCode.get(code);
    if (!acc) throw errors.notFound(`Account ${code} not found`);
    if (acc.status !== "active") throw errors.business(`Account ${code} is archived`, `حساب ${code} بایگانی شده است.`);
    if (!acc.isPostable) throw errors.business(`Account ${code} is not postable (use a leaf account)`, `حساب ${code} پست‌شدنی نیست (حساب برگه ثبت کنید).`);
  }

  const amount = input.lines.reduce((s, l) => s + l.debitToman, 0);
  const period =
    input.periodId
      ? await db.accountingPeriod.findUnique({ where: { id: input.periodId } })
      : await periodForDate(date);
  if (period && period.status === "closed") {
    throw errors.business("Cannot post into a closed period", "ثبت در دورهٔ مالی بسته‌شده مجاز نیست.");
  }

  const txnNo = await nextTxnNo();
  const row = await db.financialTransaction.create({
    data: {
      txnNo,
      kind: input.kind,
      postingKind: null,
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      date,
      amountToman: amount,
      description: input.description,
      sourceLabel: input.sourceLabel,
      destinationLabel: input.destinationLabel,
      category: input.category,
      status: opts.autoSubmit ? "pending_approval" : "draft",
      periodId: period?.id ?? null,
      createdById: actor.userId,
      submittedAt: opts.autoSubmit ? new Date() : null,
      entries: {
        create: input.lines.map((l) => ({
          accountId: byCode.get(l.accountCode)!.id,
          debitToman: l.debitToman,
          creditToman: l.creditToman,
          memo: l.memo,
        })),
      },
      events: {
        create: { fromStatus: null, toStatus: opts.autoSubmit ? "pending_approval" : "draft", actorUserId: actor.userId, note: "ایجاد تراکنش" },
      },
    },
    include: { entries: true },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.txn.created",
    entityType: "FinancialTransaction",
    entityId: row.id,
    after: { txnNo, kind: input.kind, amountToman: amount, lines: input.lines.length },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function submitTransaction(id: string, actor: { userId: string }, meta: RequestMeta) {
  const txn = await db.financialTransaction.findUnique({ where: { id }, include: { entries: true } });
  if (!txn) throw errors.notFound("Transaction not found");
  if (txn.status !== "draft") throw errors.business("Only draft transactions can be submitted", "فقط تراکنش‌های پیش‌نویس قابل ارسال برای تأیید هستند.");
  if (!linesBalanced(txn.entries)) throw errors.business("Transaction is unbalanced", "تراکنش متوازن نیست.");
  await assertDatePostable(txn.date);
  const row = await db.financialTransaction.update({
    where: { id },
    data: { status: "pending_approval", submittedAt: new Date() },
  });
  await db.transactionEvent.create({
    data: { txnId: id, fromStatus: "draft", toStatus: "pending_approval", actorUserId: actor.userId },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.txn.submitted",
    entityType: "FinancialTransaction",
    entityId: id,
    after: { txnNo: txn.txnNo },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

/**
 * Approval action. SoD rules (hard):
 *  - the creator can never approve their own transaction;
 *  - each required level needs a DISTINCT approver;
 *  - when the policy demands, one approver must hold a CEO role.
 * On the final approval the transaction posts atomically (entries become
 * effective and the status locks to `posted`).
 */
export async function actOnTransaction(
  id: string,
  decision: "approved" | "rejected",
  note: string | undefined,
  actor: { userId: string },
  meta: RequestMeta,
) {
  const txn = await db.financialTransaction.findUnique({
    where: { id },
    include: { entries: true, approvals: true, period: true },
  });
  if (!txn) throw errors.notFound("Transaction not found");
  if (txn.status !== "pending_approval") {
    throw errors.business("Only pending transactions can be approved/rejected", "فقط تراکنش‌های در انتظار تأیید قابل تصمیم‌گیری هستند.");
  }
  if (txn.createdById === actor.userId) {
    throw errors.business(
      "Separation of duties: the creator cannot approve their own transaction",
      "تفکیک وظایف: ایجادکننده نمی‌تواند تراکنش خود را تأیید کند.",
    );
  }
  const policy = await approvalPolicy();
  const { levels, requiresCeo } = requiredApprovals(txn.amountToman, txn.kind, policy);

  if (decision === "rejected") {
    const row = await db.$transaction(async (tx) => {
      const updated = await tx.financialTransaction.update({
        where: { id },
        data: { status: "rejected", rejectedReason: note ?? "رد شده توسط تأییدکننده" },
      });
      await tx.transactionApproval.create({
        data: { txnId: id, level: txn.approvals.length + 1, decision: "rejected", approverUserId: actor.userId, note },
      });
      await tx.transactionEvent.create({
        data: { txnId: id, fromStatus: "pending_approval", toStatus: "rejected", actorUserId: actor.userId, note },
      });
      return updated;
    });
    await audit({
      actorUserId: actor.userId,
      action: "finance.txn.rejected",
      entityType: "FinancialTransaction",
      entityId: id,
      after: { txnNo: txn.txnNo, note },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return row;
  }

  const priorApprovers = new Set(txn.approvals.map((a) => a.approverUserId));
  if (priorApprovers.has(actor.userId)) {
    throw errors.business("This approver already signed this transaction", "این تأییدکننده قبلاً این تراکنش را امضا کرده است.");
  }
  const actorRow = await db.user.findUnique({
    where: { id: actor.userId },
    select: { userRoles: { select: { role: { select: { code: true } } } } },
  });
  const isCeo = actorRow?.userRoles.some((ur) => ur.role.code === "CEO") ?? false;
  const afterThis = {
    count: txn.approvals.length + 1,
    hasCeo: txn.approvals.some((a) => isCeo) || isCeo,
  };
  if (afterThis.count < levels) {
    const row = await db.$transaction(async (tx) => {
      const updated = await tx.financialTransaction.update({ where: { id }, data: { status: "pending_approval" } });
      await tx.transactionApproval.create({
        data: { txnId: id, level: afterThis.count, decision: "approved", approverUserId: actor.userId, note },
      });
      await tx.transactionEvent.create({
        data: { txnId: id, fromStatus: "pending_approval", toStatus: "pending_approval", actorUserId: actor.userId, note: `تأیید سطح ${afterThis.count} از ${levels}` },
      });
      return updated;
    });
    await audit({
      actorUserId: actor.userId,
      action: "finance.txn.approval_level",
      entityType: "FinancialTransaction",
      entityId: id,
      after: { txnNo: txn.txnNo, level: afterThis.count, of: levels },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return { ...row, pendingLevel: afterThis.count, requiredLevels: levels };
  }
  if (requiresCeo && !afterThis.hasCeo) {
    throw errors.business(
      `This amount requires an approval by the CEO role (${levels} levels)`,
      `این مبلغ به تأیید مدیرعامل نیز نیاز دارد (${levels} سطح).`,
    );
  }
  if (afterThis.count > levels) {
    throw errors.business("All required approvals are already recorded", "همهٔ تأییدهای لازم ثبت شده است.");
  }

  // Final approval → post atomically.
  const posted = await db.$transaction(async (tx) => {
    await tx.transactionApproval.create({
      data: { txnId: id, level: afterThis.count, decision: "approved", approverUserId: actor.userId, note },
    });
    const updated = await tx.financialTransaction.update({
      where: { id },
      data: { status: "posted", approvedById: actor.userId, approvedAt: new Date(), postedById: actor.userId, postedAt: new Date() },
    });
    await tx.transactionEvent.create({
      data: { txnId: id, fromStatus: "pending_approval", toStatus: "posted", actorUserId: actor.userId, note: `تأیید نهایی و ثبت در دفتر (${levels} سطح)` },
    });
    return updated;
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.txn.posted",
    entityType: "FinancialTransaction",
    entityId: id,
    after: { txnNo: txn.txnNo, amountToman: txn.amountToman, levels, byCeo: isCeo },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return posted;
}

/**
 * Reverse a POSTED transaction: creates a NEW balanced transaction with
 * mirrored lines, links both, and marks the original `reversed`. The original
 * rows are never mutated (append-only integrity).
 */
export async function reverseTransaction(id: string, reason: string, actor: { userId: string }, meta: RequestMeta) {
  const original = await db.financialTransaction.findUnique({ where: { id }, include: { entries: true } });
  if (!original) throw errors.notFound("Transaction not found");
  if (original.status !== "posted") throw errors.business("Only posted transactions can be reversed", "فقط تراکنش‌های ثبت‌شده قابل ابطال هستند.");
  if (original.reversedByTxnId) throw errors.business("Transaction already reversed", "این تراکنش قبلاً ابطال شده است.");

  const txnNo = await nextTxnNo();
  const reversal = await db.$transaction(async (tx) => {
    const rev = await tx.financialTransaction.create({
      data: {
        txnNo,
        kind: original.kind,
        postingKind: "reversal",
        refType: original.refType,
        refId: original.refId,
        refNo: original.txnNo,
        date: new Date(),
        amountToman: original.amountToman,
        description: `ابطال ${original.txnNo} — ${reason}`.slice(0, 500),
        sourceLabel: original.destinationLabel,
        destinationLabel: original.sourceLabel,
        category: original.category,
        status: "posted",
        periodId: await periodIdFor(tx, new Date()),
        createdById: actor.userId,
        postedById: actor.userId,
        postedAt: new Date(),
        entries: {
          create: original.entries.map((e) => ({
            accountId: e.accountId,
            debitToman: e.creditToman,
            creditToman: e.debitToman,
            memo: `ابطال ${original.txnNo}`,
          })),
        },
        events: { create: { toStatus: "posted", actorUserId: actor.userId, note: `ابطال ${original.txnNo}` } },
      },
    });
    await tx.financialTransaction.update({ where: { id }, data: { status: "reversed", reversedByTxnId: rev.id } });
    await tx.transactionEvent.create({
      data: { txnId: original.id, fromStatus: "posted", toStatus: "reversed", actorUserId: actor.userId, note: `ابطال با ${rev.txnNo}` },
    });
    return rev;
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.txn.reversed",
    entityType: "FinancialTransaction",
    entityId: id,
    before: { txnNo: original.txnNo, amountToman: original.amountToman },
    after: { reversalTxnNo: reversal.txnNo, reason },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return reversal;
}

async function periodIdFor(tx: Prisma.TransactionClient, date: Date): Promise<string | null> {
  const p = await tx.accountingPeriod.findFirst({
    where: { startDate: { lte: date }, endDate: { gte: date }, status: { not: "closed" } },
    orderBy: { startDate: "desc" },
    select: { id: true },
  });
  return p?.id ?? null;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listTransactions(opts: {
  kind?: string;
  status?: string;
  q?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}) {
  const where: Prisma.FinancialTransactionWhereInput = {
    ...(opts.kind ? { kind: opts.kind } : {}),
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.from || opts.to
      ? { date: { ...(opts.from ? { gte: dayStart(opts.from) } : {}), ...(opts.to ? { lte: dayStart(opts.to) } : {}) } }
      : {}),
    ...(opts.q
      ? {
          OR: [
            { txnNo: { contains: opts.q } },
            { description: { contains: opts.q } },
            { refNo: { contains: opts.q } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.financialTransaction.count({ where }),
    db.financialTransaction.findMany({
      where,
      orderBy: { date: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
      include: {
        entries: { include: { account: { select: { code: true, nameFa: true } } } },
        approvals: { select: { level: true, decision: true, approverUserId: true } },
      },
    }),
  ]);
  return { total, rows };
}

export async function transactionDetail(id: string) {
  const txn = await db.financialTransaction.findUnique({
    where: { id },
    include: {
      entries: { include: { account: { select: { code: true, nameFa: true, classification: true } } } },
      approvals: true,
      events: { orderBy: { createdAt: "asc" } },
      documents: true,
      reversalOf: { select: { txnNo: true, id: true } },
      reversalTarget: { select: { txnNo: true, id: true } },
      bankStatementLines: { select: { id: true, lineNo: true, txnDate: true, amountToman: true, direction: true } },
      period: { select: { nameFa: true } },
    },
  });
  if (!txn) throw errors.notFound("Transaction not found");
  return txn;
}

export async function txnPendingApprovalCount(): Promise<number> {
  return db.financialTransaction.count({ where: { status: "pending_approval" } });
}
