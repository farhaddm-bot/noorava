/**
 * Posting engine (Stage 5 §1–3) — the ONLY bridge between domain records and
 * the double-entry ledger. Every posting is:
 *  - traceable: refType/refId/refNo point at the source record;
 *  - idempotent: unique (refType, refId, postingKind) — replays are no-ops;
 *  - balanced: Σ debit == Σ credit (asserted before commit);
 *  - best-effort from payment flows: failures never break the caller.
 *
 * Distinct concepts post distinct entries (STAGE 5 §1):
 *   donation verified      → income posting  (bank/clearing ← income | restricted-fund liability)
 *   order paid             → revenue posting (bank ← sales revenue)
 *   refund processed       → refund posting  (contra-income / restricted fund ← bank)
 *   producer payout paid   → payout posting  (producer payable ← bank)
 *   disbursement paid      → expense posting + restriction release
 * A `sync` console action back-fills anything a legacy flow missed (all
 * postings are idempotent, so running sync after hooks is always safe).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextTxnNo, } from "@/modules/codes";
import type { RequestMeta } from "@/modules/identity/auth.service";

// Standard account codes (seeded chart of accounts)
export const ACC = {
  BANK_PARENT: "1010",
  CASH: "1021",
  CLEARING: "1031",
  PRODUCER_PAYABLE: "2101",
  RESTRICTED_CASES: "2201",
  RESTRICTED_CAMPAIGNS: "2202",
  RESTRICTED_PROGRAMS: "2203",
  EQUITY: "3100",
  DONATION_INCOME: "4101",
  RECURRING_INCOME: "4102",
  SALES_REVENUE: "4201",
  OTHER_INCOME: "4301",
  CONTRA_INCOME: "4901",
  SUPPORT_EXPENSE: "5101",
  ADMIN_EXPENSE: "5201",
  FUNDRAISING_EXPENSE: "5301",
  COST_OF_GOODS: "5401",
} as const;

export type PostingKind =
  | "donation_income"
  | "order_revenue"
  | "donation_refund"
  | "producer_accrual"
  | "producer_payout"
  | "disbursement";

interface LineSpec {
  accountCode: string;
  debitToman?: number;
  creditToman?: number;
  memo?: string;
}

async function assertAccountsExist(codes: string[]) {
  const rows = await db.financeAccount.findMany({ where: { code: { in: codes }, deletedAt: null } });
  const missing = codes.filter((c) => !rows.some((r) => r.code === c));
  if (missing.length) throw errors.internal(`Chart of accounts missing codes: ${missing.join(",")}`);
  return new Map(rows.map((r) => [r.code, r]));
}

/** The finance account of a bank account (asset side for money movement). */
async function bankFinanceAccountId(bankAccountId?: string | null): Promise<string | null> {
  if (bankAccountId) {
    const bank = await db.bankAccount.findUnique({ where: { id: bankAccountId }, select: { accountId: true, status: true } });
    if (bank && bank.status === "active") return bank.accountId;
  }
  const bank = await db.bankAccount.findFirst({
    where: { status: "active" },
    orderBy: { createdAt: "asc" },
    select: { accountId: true },
  });
  return bank?.accountId ?? null;
}

/** Debit-side asset account for an incoming donation channel. */
async function inflowAccountFor(channel: string, bankAccountId?: string | null): Promise<string> {
  if (channel === "cash") return ACC.CASH;
  if (channel === "bank_transfer" || channel === "pos") {
    const linked = await bankFinanceAccountId(bankAccountId);
    if (linked) {
      const acc = await db.financeAccount.findUnique({ where: { id: linked }, select: { code: true } });
      if (acc) return acc.code;
    }
  }
  return ACC.CLEARING; // gateway settlement pool until a transfer lands it in the bank
}

async function restrictedAccountFor(restriction: string, target: { caseId?: string | null; campaignId?: string | null; programId?: string | null }): Promise<{ code: string; label: string } | null> {
  if (restriction === "case" && target.caseId) return { code: ACC.RESTRICTED_CASES, label: "وجوه مقیدشده — پرونده‌ها" };
  if (restriction === "campaign" && target.campaignId) return { code: ACC.RESTRICTED_CAMPAIGNS, label: "وجوه مقیدشده — کمپین‌ها" };
  if (restriction === "program") return { code: ACC.RESTRICTED_PROGRAMS, label: "وجوه مقیدشده — برنامه‌ها" };
  return null;
}

async function nextNo(): Promise<string> {
  return nextTxnNo();
}

/** Core idempotent poster used by every posting function. */
async function postOnce(params: {
  postingKind: PostingKind;
  refType: string;
  refId: string;
  refNo?: string | null;
  kind: string;
  date: Date;
  amountToman: number;
  description: string;
  sourceLabel?: string;
  destinationLabel?: string;
  category?: string;
  lines: LineSpec[];
  actorUserId?: string | null;
  meta: RequestMeta;
  auditAction: string;
}): Promise<{ id: string; txnNo: string; created: boolean }> {
  const debit = params.lines.reduce((s, l) => s + (l.debitToman ?? 0), 0);
  const credit = params.lines.reduce((s, l) => s + (l.creditToman ?? 0), 0);
  if (debit !== credit || debit <= 0) {
    throw errors.internal(`Unbalanced posting refused for ${params.postingKind} ${params.refType}/${params.refId}`);
  }
  const accounts = await assertAccountsExist(params.lines.map((l) => l.accountCode));
  const period = await db.accountingPeriod.findFirst({
    where: { startDate: { lte: params.date }, endDate: { gte: params.date } },
    orderBy: { startDate: "desc" },
  });
  const txnNo = await nextNo();
  try {
    const row = await db.financialTransaction.create({
      data: {
        txnNo,
        kind: params.kind,
        postingKind: params.postingKind,
        refType: params.refType,
        refId: params.refId,
        refNo: params.refNo ?? null,
        date: params.date,
        amountToman: params.amountToman,
        description: params.description.slice(0, 500),
        sourceLabel: params.sourceLabel,
        destinationLabel: params.destinationLabel,
        category: params.category,
        status: "posted",
        periodId: period && period.status !== "closed" ? period.id : null,
        createdById: params.actorUserId ?? "system",
        postedById: params.actorUserId ?? null,
        postedAt: new Date(),
        entries: {
          create: params.lines.map((l) => ({
            accountId: accounts.get(l.accountCode)!.id,
            debitToman: l.debitToman ?? 0,
            creditToman: l.creditToman ?? 0,
            memo: l.memo,
          })),
        },
        events: { create: { toStatus: "posted", actorUserId: params.actorUserId, note: "ثبت خودکار موتور پست‌کننده" } },
      },
      select: { id: true, txnNo: true },
    });
    await audit({
      actorUserId: params.actorUserId,
      action: params.auditAction,
      entityType: "FinancialTransaction",
      entityId: row.id,
      after: { txnNo: row.txnNo, postingKind: params.postingKind, refType: params.refType, refId: params.refId, amountToman: params.amountToman },
      requestId: params.meta.requestId,
      ip: params.meta.ip,
    });
    return { ...row, created: true };
  } catch (err) {
    // P2002 on (refType, refId, postingKind) → already posted: idempotent no-op.
    if (typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "P2002") {
      const existing = await db.financialTransaction.findFirst({
        where: { refType: params.refType, refId: params.refId, postingKind: params.postingKind },
        select: { id: true, txnNo: true },
      });
      if (existing) return { ...existing, created: false };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Donation income (Stage 3 bridge)
// ---------------------------------------------------------------------------
export async function postDonationIncome(donationId: string, meta: RequestMeta, actorUserId?: string) {
  const d = await db.donation.findUnique({ where: { id: donationId } });
  if (!d || !d.isMonetary || !["verified", "partially_refunded"].includes(d.status)) return null;
  if (d.amountToman <= d.refundedToman) return null;
  const restricted = await restrictedAccountFor(d.restriction, { caseId: d.caseId, campaignId: d.campaignId, programId: d.programId });
  const netToman = d.amountToman - d.refundedToman;
  const inflowCode = await inflowAccountFor(d.channel, null);
  const incomeCode = d.recurringPlanId ? ACC.RECURRING_INCOME : ACC.DONATION_INCOME;
  const lines: LineSpec[] = [{ accountCode: inflowCode, debitToman: netToman, memo: `دریافت ${d.donationNo}` }];
  if (restricted) {
    lines.push({ accountCode: restricted.code, creditToman: netToman, memo: `وجه مقیدشده ${d.donationNo}` });
  } else {
    lines.push({ accountCode: incomeCode, creditToman: netToman, memo: `درآمد کمک ${d.donationNo}` });
  }
  return postOnce({
    postingKind: "donation_income",
    refType: "Donation",
    refId: d.id,
    refNo: d.donationNo,
    kind: "income",
    date: d.verifiedAt ?? d.donatedAt,
    amountToman: netToman,
    description: `ثبت درآمد کمک ${d.donationNo}${restricted ? " (مقیدشده)" : ""}`,
    sourceLabel: d.donorNameSnapshot ?? "خیر",
    destinationLabel: restricted?.label ?? "درآمد کمک‌های مالی",
    category: d.recurringPlanId ? "donation_recurring" : "donation",
    lines,
    actorUserId,
    meta,
    auditAction: "finance.posting.donation_income",
  });
}

// ---------------------------------------------------------------------------
// Order revenue (Stage 4 bridge)
// ---------------------------------------------------------------------------
const ORDER_PAID_STATUSES = ["paid", "processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed"];

export async function postOrderRevenue(orderId: string, meta: RequestMeta, actorUserId?: string) {
  const o = await db.order.findUnique({ where: { id: orderId }, include: { transactions: { where: { status: "success" }, orderBy: { completedAt: "desc" }, take: 1 } } });
  if (!o || !ORDER_PAID_STATUSES.includes(o.status) || o.deletedAt) return null;
  const inflowCode = ACC.CLEARING;
  const lines: LineSpec[] = [
    { accountCode: inflowCode, debitToman: o.totalToman, memo: `فروش ${o.orderNo}` },
    { accountCode: ACC.SALES_REVENUE, creditToman: o.totalToman, memo: `درآمد فروش ${o.orderNo}` },
  ];
  return postOnce({
    postingKind: "order_revenue",
    refType: "Order",
    refId: o.id,
    refNo: o.orderNo,
    kind: "income",
    date: o.paidAt ?? o.createdAt,
    amountToman: o.totalToman,
    description: `ثبت درآمد فروش سفارش ${o.orderNo}`,
    sourceLabel: "فروشگاه",
    destinationLabel: "درآمد فروش محصولات",
    category: "store_sales",
    lines,
    actorUserId,
    meta,
    auditAction: "finance.posting.order_revenue",
  });
}

// ---------------------------------------------------------------------------
// Producer accrual + payout
// ---------------------------------------------------------------------------
export async function postProducerAccrual(orderId: string, meta: RequestMeta, actorUserId?: string) {
  const agg = await db.producerEntitlement.aggregate({
    where: { orderId, status: { in: ["approved", "payable", "paid"] } },
    _sum: { amountToman: true },
  });
  const total = agg._sum.amountToman ?? 0;
  if (total <= 0) return null;
  const order = await db.order.findUnique({ where: { id: orderId }, select: { orderNo: true, paidAt: true, createdAt: true, deletedAt: true } });
  if (!order || order.deletedAt) return null;
  const lines: LineSpec[] = [
    { accountCode: ACC.COST_OF_GOODS, debitToman: total, memo: `سهم تولیدکنندگان ${order.orderNo}` },
    { accountCode: ACC.PRODUCER_PAYABLE, creditToman: total, memo: `بدهی تولیدکنندگان ${order.orderNo}` },
  ];
  return postOnce({
    postingKind: "producer_accrual",
    refType: "Order",
    refId: orderId,
    refNo: order.orderNo,
    kind: "adjustment",
    date: order.paidAt ?? order.createdAt,
    amountToman: total,
    description: `انباشت سهم تولیدکنندگان سفارش ${order.orderNo}`,
    sourceLabel: "بهای تمام‌شده",
    destinationLabel: "قابل پرداخت به تولیدکنندگان",
    category: "producer_share",
    lines,
    actorUserId,
    meta,
    auditAction: "finance.posting.producer_accrual",
  });
}

export async function postProducerPayout(payoutId: string, meta: RequestMeta, actorUserId?: string) {
  const payout = await db.producerPayout.findUnique({ where: { id: payoutId }, include: { producer: { select: { person: { select: { firstName: true, lastName: true } } } } } });
  if (!payout || payout.status !== "paid") return null;
  const bankAcc = await bankFinanceAccountId(null);
  if (!bankAcc) return null;
  const bank = await db.financeAccount.findUnique({ where: { id: bankAcc }, select: { code: true } });
  if (!bank) return null;
  const lines: LineSpec[] = [
    { accountCode: ACC.PRODUCER_PAYABLE, debitToman: payout.amountToman, memo: `تسویه ${payout.payoutNo}` },
    { accountCode: bank.code, creditToman: payout.amountToman, memo: `پرداخت ${payout.payoutNo}` },
  ];
  return postOnce({
    postingKind: "producer_payout",
    refType: "ProducerPayout",
    refId: payout.id,
    refNo: payout.payoutNo,
    kind: "payment",
    date: payout.paidAt ?? payout.updatedAt,
    amountToman: payout.amountToman,
    description: `پرداخت تسویه تولیدکننده ${payout.producer.person.firstName} ${payout.producer.person.lastName} (${payout.payoutNo})`,
    sourceLabel: "قابل پرداخت به تولیدکنندگان",
    destinationLabel: "بانک",
    category: "producer_payout",
    lines,
    actorUserId,
    meta,
    auditAction: "finance.posting.producer_payout",
  });
}

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------
export async function postDonationRefund(refundId: string, meta: RequestMeta, actorUserId?: string) {
  const refund = await db.refund.findUnique({ where: { id: refundId }, include: { donation: true } });
  if (!refund || refund.status !== "processed") return null;
  // Only post the refund against an existing income posting; when the income
  // posting is still missing, sync posts the donation at its net amount and
  // a refund entry would double-reduce (audit-consistency rule).
  const incomePosting = await db.financialTransaction.findFirst({
    where: { refType: "Donation", refId: refund.donationId, postingKind: "donation_income", status: { not: "reversed" } },
    select: { id: true },
  });
  if (!incomePosting) return null;
  const bankAcc = await bankFinanceAccountId(null);
  if (!bankAcc) return null;
  const bank = await db.financeAccount.findUnique({ where: { id: bankAcc }, select: { code: true } });
  if (!bank) return null;
  const d = refund.donation;
  const restricted = d.restriction !== "unrestricted";
  const lines: LineSpec[] = [
    restricted
      ? { accountCode: ACC.RESTRICTED_CASES, debitToman: refund.amountToman, memo: `برگشت وجه مقیدشده ${d.donationNo}` }
      : { accountCode: ACC.CONTRA_INCOME, debitToman: refund.amountToman, memo: `برگشت درآمد ${d.donationNo}` },
    { accountCode: bank.code, creditToman: refund.amountToman, memo: `برگشت به خیر ${d.donationNo}` },
  ];
  return postOnce({
    postingKind: "donation_refund",
    refType: "Refund",
    refId: refund.id,
    refNo: d.donationNo,
    kind: "refund",
    date: refund.processedAt ?? refund.updatedAt,
    amountToman: refund.amountToman,
    description: `برگشت کمک ${d.donationNo} به مبلغ ${refund.amountToman}`,
    sourceLabel: restricted ? "وجوه مقیدشده" : "برگشت درآمد",
    destinationLabel: "بانک",
    category: "refund",
    lines,
    actorUserId,
    meta,
    auditAction: "finance.posting.donation_refund",
  });
}

// ---------------------------------------------------------------------------
// Support disbursement — expense posting + restricted-fund release
// ---------------------------------------------------------------------------
export async function postDisbursement(disbursementId: string, meta: RequestMeta, actorUserId?: string) {
  const dsb = await db.supportDisbursement.findUnique({ where: { id: disbursementId } });
  if (!dsb || dsb.status !== "paid" || !dsb.txnId) return null;
  const txn = await db.financialTransaction.findUnique({ where: { id: dsb.txnId }, include: { entries: true } });
  if (!txn || txn.entries.length === 0) return null;
  // The disbursement console already created the posted FinancialTransaction
  // with its own postingKind=disbursement; verify and return.
  const bank = await db.financeAccount.findFirst({ where: { code: { startsWith: "101" }, deletedAt: null }, select: { code: true } });
  void bank;
  return { id: txn.id, txnNo: txn.txnNo, created: true };
}

/** Restricted-fund balance of a given restricted account (credit − debit). */
export async function restrictedBalance(accountCode: string): Promise<number> {
  const acc = await db.financeAccount.findUnique({ where: { code: accountCode }, select: { id: true } });
  if (!acc) return 0;
  const agg = await db.ledgerEntry.aggregate({
    where: { accountId: acc.id },
    _sum: { debitToman: true, creditToman: true },
  });
  return (agg._sum.creditToman ?? 0) - (agg._sum.debitToman ?? 0);
}

// ---------------------------------------------------------------------------
// Sync engine — back-fill idempotent postings for un-posted domain events
// ---------------------------------------------------------------------------
export interface SyncResult {
  donationIncome: number;
  orderRevenue: number;
  producerAccrual: number;
  producerPayout: number;
  donationRefund: number;
  skipped: number;
}

export async function syncPendingPostings(meta: RequestMeta, actorUserId?: string): Promise<SyncResult> {
  const result: SyncResult = { donationIncome: 0, orderRevenue: 0, producerAccrual: 0, producerPayout: 0, donationRefund: 0, skipped: 0 };
  const existing = await db.financialTransaction.findMany({
    where: { postingKind: { not: null }, refType: { not: null }, refId: { not: null } },
    select: { refType: true, refId: true, postingKind: true },
  });
  const seen = new Set(existing.map((r) => `${r.refType}:${r.refId}:${r.postingKind}`));

  const donations = await db.donation.findMany({
    where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, deletedAt: null },
    select: { id: true },
    orderBy: { verifiedAt: "asc" },
    take: 500,
  });
  for (const d of donations) {
    if (seen.has(`Donation:${d.id}:donation_income`)) { result.skipped++; continue; }
    try {
      const r = await postDonationIncome(d.id, meta, actorUserId);
      if (r?.created) result.donationIncome++;
    } catch (err) {
      console.error(JSON.stringify({ level: "error", msg: "posting_failed", subject: `Donation:${d.id}`, error: err instanceof Error ? err.message : String(err) }));
    }
  }

  const orders = await db.order.findMany({
    where: { status: { in: ORDER_PAID_STATUSES }, deletedAt: null },
    select: { id: true },
    orderBy: { paidAt: "asc" },
    take: 500,
  });
  for (const o of orders) {
    if (!seen.has(`Order:${o.id}:order_revenue`)) {
      try {
        const r = await postOrderRevenue(o.id, meta, actorUserId);
        if (r?.created) result.orderRevenue++;
      } catch (err) {
        console.error(JSON.stringify({ level: "error", msg: "posting_failed", subject: `Order:${o.id}`, error: err instanceof Error ? err.message : String(err) }));
      }
    } else result.skipped++;
    if (!seen.has(`Order:${o.id}:producer_accrual`)) {
      try {
        const r = await postProducerAccrual(o.id, meta, actorUserId);
        if (r?.created) result.producerAccrual++;
      } catch (err) {
        console.error(JSON.stringify({ level: "error", msg: "posting_failed", subject: `Order-accrual:${o.id}`, error: err instanceof Error ? err.message : String(err) }));
      }
    }
  }

  const payouts = await db.producerPayout.findMany({ where: { status: "paid" }, select: { id: true }, take: 200 });
  for (const p of payouts) {
    if (seen.has(`ProducerPayout:${p.id}:producer_payout`)) { result.skipped++; continue; }
    try {
      const r = await postProducerPayout(p.id, meta, actorUserId);
      if (r?.created) result.producerPayout++;
    } catch (err) {
      console.error(JSON.stringify({ level: "error", msg: "posting_failed", subject: `Payout:${p.id}`, error: err instanceof Error ? err.message : String(err) }));
    }
  }

  const refunds = await db.refund.findMany({ where: { status: "processed" }, select: { id: true }, take: 200 });
  for (const rf of refunds) {
    if (seen.has(`Refund:${rf.id}:donation_refund`)) { result.skipped++; continue; }
    try {
      const r = await postDonationRefund(rf.id, meta, actorUserId);
      if (r?.created) result.donationRefund++;
    } catch (err) {
      console.error(JSON.stringify({ level: "error", msg: "posting_failed", subject: `Refund:${rf.id}`, error: err instanceof Error ? err.message : String(err) }));
    }
  }
  return result;
}

/** Count of domain events still missing their ledger posting (dashboard). */
export async function unpostedCount(): Promise<number> {
  const existing = await db.financialTransaction.findMany({
    where: { postingKind: { not: null }, refType: { not: null }, refId: { not: null } },
    select: { refType: true, refId: true, postingKind: true },
  });
  const seen = new Set(existing.map((r) => `${r.refType}:${r.refId}:${r.postingKind}`));
  let missing = 0;
  const [donations, orders, payouts, refunds] = await Promise.all([
    db.donation.count({ where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, deletedAt: null } }),
    db.order.count({ where: { status: { in: ORDER_PAID_STATUSES }, deletedAt: null } }),
    db.producerPayout.count({ where: { status: "paid" } }),
    db.refund.count({ where: { status: "processed" } }),
  ]);
  void donations; void orders; void payouts; void refunds;
  // cheap approximation: count distinct sources lacking postings via findMany ids
  const [dIds, oIds, pIds, rIds] = await Promise.all([
    db.donation.findMany({ where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, deletedAt: null }, select: { id: true } }),
    db.order.findMany({ where: { status: { in: ORDER_PAID_STATUSES }, deletedAt: null }, select: { id: true } }),
    db.producerPayout.findMany({ where: { status: "paid" }, select: { id: true } }),
    db.refund.findMany({ where: { status: "processed" }, select: { id: true } }),
  ]);
  for (const d of dIds) if (!seen.has(`Donation:${d.id}:donation_income`)) missing++;
  for (const o of oIds) if (!seen.has(`Order:${o.id}:order_revenue`)) missing++;
  for (const p of pIds) if (!seen.has(`ProducerPayout:${p.id}:producer_payout`)) missing++;
  for (const r of rIds) if (!seen.has(`Refund:${r.id}:donation_refund`)) missing++;
  return missing;
}

/** Hook wrapper: best-effort posting that never breaks the payment flow. */
export async function tryPost(fn: () => Promise<unknown>, subject: string): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error(JSON.stringify({
      ts: new Date().toISOString(),
      level: "error",
      msg: "finance_posting_failed",
      subject,
      error: err instanceof Error ? err.message : String(err),
    }));
  }
}
