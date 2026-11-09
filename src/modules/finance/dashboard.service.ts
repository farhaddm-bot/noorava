/**
 * Financial dashboard (Stage 5 §7) — live KPIs that DISTINGUISH:
 *  - accounting balances (double-entry book totals)
 *  - available cash (bank book balances)
 *  - restricted funds (liability accounts for earmarked money)
 */
import { db } from "@/lib/db";
import { unpostedCount } from "@/modules/finance/posting.service";
import { reconciliationSummary } from "@/modules/finance/banks.service";

async function postedAgg(where: { date?: { gte?: Date; lte?: Date } } = {}) {
  return db.ledgerEntry.groupBy({
    by: ["accountId"],
    where: { txn: { status: { in: ["posted", "reversed"] }, ...(where.date ? { date: where.date } : {}) } },
    _sum: { debitToman: true, creditToman: true },
  });
}

export interface FinanceDashboard {
  totals: {
    totalIncomeToman: number;
    totalExpenseToman: number;
    netToman: number;
  };
  donations: {
    verifiedToman: number;
    verifiedCount: number;
    inKindCount: number;
  };
  campaignFundingToman: number;
  caseDisbursedToman: number;
  storeRevenueToman: number;
  producer: {
    liabilityToman: number;
    payablePayoutsToman: number;
  };
  banks: Array<{ id: string; labelFa: string; bankName: string; bookBalanceToman: number }>;
  cashAvailableToman: number;
  restrictedToman: number;
  approvals: {
    pendingTxns: number;
    pendingDisbursements: number;
  };
  reconciliation: {
    unmatched: number;
    matched: number;
    ignored: number;
  };
  unpostedEvents: number;
  ledgerIntegrity: {
    debitToman: number;
    creditToman: number;
    balanced: boolean;
  };
}

export async function financeDashboard(): Promise<FinanceDashboard> {
  const accounts = await db.financeAccount.findMany({ where: { deletedAt: null }, select: { id: true, code: true, classification: true, kind: true } });
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const balances = await postedAgg();
  const signed = (accountId: string): number => {
    const acc = byId.get(accountId);
    const b = balances.find((x) => x.accountId === accountId);
    if (!b) return 0;
    const debit = b._sum.debitToman ?? 0;
    const credit = b._sum.creditToman ?? 0;
    if (!acc) return debit - credit;
    const normalDebit = ["asset", "expense"].includes(acc.classification);
    return normalDebit ? debit - credit : credit - debit;
  };

  const sumTree = (roots: typeof accounts, pick: (a: typeof accounts[number]) => boolean): number => {
    const ids = accounts.filter(pick).map((a) => a.id);
    return ids.reduce((s, id) => s + signed(id), 0);
  };
  const totalIncome = sumTree(accounts, (a) => a.classification === "income");
  const totalExpense = sumTree(accounts, (a) => a.classification === "expense");

  const [donationAgg, inKindCount, campaignAlloc, caseDsb, storeOrders, producerPayableAcc, payablePayouts, banks, bankBalances, restrictedAccs, pendingTxns, pendingDsb, recon, unposted] = await Promise.all([
    db.donation.aggregate({ where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true }, _sum: { amountToman: true }, _count: true }),
    db.donation.count({ where: { isMonetary: false, status: { not: "pending" } } }),
    db.donationAllocation.aggregate({ where: { targetType: "campaign" }, _sum: { amountToman: true } }),
    db.supportDisbursement.aggregate({ where: { status: "paid" }, _sum: { amountToman: true } }),
    db.order.aggregate({ where: { status: { in: ["paid", "processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed"] }, deletedAt: null }, _sum: { totalToman: true } }),
    db.ledgerEntry.findMany({
      where: { account: { kind: "producer_payable" }, txn: { status: { in: ["posted", "reversed"] } } },
      select: { debitToman: true, creditToman: true },
    }),
    db.producerPayout.aggregate({ where: { status: { in: ["pending_approval", "approved"] } }, _sum: { amountToman: true } }),
    db.bankAccount.findMany({ where: { status: "active" }, select: { id: true, labelFa: true, bankName: true, accountId: true, openingBalanceToman: true } }),
    db.ledgerEntry.groupBy({ by: ["accountId"], where: { account: { kind: "bank" }, txn: { status: { in: ["posted", "reversed"] } } }, _sum: { debitToman: true, creditToman: true } }),
    db.ledgerEntry.findMany({
      where: { account: { kind: "restricted_fund" }, txn: { status: { in: ["posted", "reversed"] } } },
      select: { debitToman: true, creditToman: true },
    }),
    db.financialTransaction.count({ where: { status: "pending_approval" } }),
    db.supportDisbursement.count({ where: { status: "pending_approval" } }),
    reconciliationSummary(),
    unpostedCount(),
  ]);

  const bankById = new Map(bankBalances.map((b) => [b.accountId, (b._sum.debitToman ?? 0) - (b._sum.creditToman ?? 0)]));
  const bankRows = banks.map((b) => ({
    id: b.id,
    labelFa: b.labelFa,
    bankName: b.bankName,
    bookBalanceToman: b.openingBalanceToman + (bankById.get(b.accountId) ?? 0),
  }));

  const producerLiability = producerPayableAcc.reduce((s, e) => s + e.creditToman - e.debitToman, 0);
  const restricted = restrictedAccs.reduce((s, e) => s + e.creditToman - e.debitToman, 0);

  const ledgerSums = await db.ledgerEntry.aggregate({ where: { txn: { status: { in: ["posted", "reversed"] } } }, _sum: { debitToman: true, creditToman: true } });
  const debit = ledgerSums._sum.debitToman ?? 0;
  const credit = ledgerSums._sum.creditToman ?? 0;

  return {
    totals: {
      totalIncomeToman: totalIncome,
      totalExpenseToman: totalExpense,
      netToman: totalIncome - totalExpense,
    },
    donations: {
      verifiedToman: donationAgg._sum.amountToman ?? 0,
      verifiedCount: donationAgg._count,
      inKindCount,
    },
    campaignFundingToman: Math.max(0, campaignAlloc._sum.amountToman ?? 0),
    caseDisbursedToman: caseDsb._sum.amountToman ?? 0,
    storeRevenueToman: storeOrders._sum.totalToman ?? 0,
    producer: {
      liabilityToman: Math.max(0, producerLiability),
      payablePayoutsToman: payablePayouts._sum.amountToman ?? 0,
    },
    banks: bankRows,
    cashAvailableToman: bankRows.reduce((s, b) => s + b.bookBalanceToman, 0),
    restrictedToman: Math.max(0, restricted),
    approvals: { pendingTxns, pendingDisbursements: pendingDsb },
    reconciliation: recon,
    unpostedEvents: unposted,
    ledgerIntegrity: { debitToman: debit, creditToman: credit, balanced: debit === credit },
  };
}
