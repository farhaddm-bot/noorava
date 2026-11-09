/**
 * Financial reports (Stage 5 §11) — permission-gated, date-filtered,
 * CSV-exportable. All money math is integer Toman; every figure traces to the
 * double-entry ledger or the append-only domain ledgers.
 *
 * Reports: income_statement · balance_sheet · cash_flow · donations ·
 * campaigns · expenses · case_disbursements · producer_payouts ·
 * bank_reconciliation · general_ledger · period_comparison.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";

export const REPORT_KINDS = [
  "income_statement",
  "balance_sheet",
  "cash_flow",
  "donations",
  "campaigns",
  "expenses",
  "case_disbursements",
  "producer_payouts",
  "bank_reconciliation",
  "general_ledger",
  "period_comparison",
] as const;

export type ReportKind = (typeof REPORT_KINDS)[number];

interface Window {
  from: Date;
  to: Date;
}

function windowOf(from?: string, to?: string): Window {
  const now = new Date();
  const start = from ? new Date(from.length === 10 ? `${from}T00:00:00.000Z` : from) : new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const end = to ? new Date(to.length === 10 ? `${to}T23:59:59.999Z` : to) : now;
  return { from: start, to: end };
}

async function postedEntries(win: Window) {
  return db.ledgerEntry.findMany({
    where: { txn: { status: { in: ["posted", "reversed"] }, date: { gte: win.from, lte: win.to } } },
    include: {
      account: { select: { code: true, nameFa: true, classification: true, normalSide: true, kind: true } },
      txn: { select: { txnNo: true, kind: true, date: true, description: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

function classificationBalance(
  entries: Awaited<ReturnType<typeof postedEntries>>,
  classification: string,
  { withinWindow = true } = {},
): number {
  return entries
    .filter((e) => e.account.classification === classification)
    .reduce((s, e) => {
      const normalDebit = ["asset", "expense"].includes(e.account.classification);
      const delta = normalDebit ? e.debitToman - e.creditToman : e.creditToman - e.debitToman;
      return s + (withinWindow ? delta : delta);
    }, 0);
}

// ---------------------------------------------------------------------------
// Statement reports
// ---------------------------------------------------------------------------
export async function incomeStatement(from?: string, to?: string) {
  const win = windowOf(from, to);
  const entries = await postedEntries(win);
  const byKind = new Map<string, number>();
  for (const e of entries) {
    if (e.account.classification !== "income") continue;
    const delta = e.creditToman - e.debitToman;
    const key = e.account.code.startsWith("410") ? "donations" : e.account.code.startsWith("420") ? "store_sales" : e.account.code.startsWith("490") ? "refunds_contra" : "other";
    byKind.set(key, (byKind.get(key) ?? 0) + delta);
  }
  const expenseByKind = new Map<string, number>();
  for (const e of entries) {
    if (e.account.classification !== "expense") continue;
    const key = e.account.kind.replace("expense_", "");
    expenseByKind.set(key, (expenseByKind.get(key) ?? 0) + (e.debitToman - e.creditToman));
  }
  const income = [...byKind.values()].reduce((s, v) => s + v, 0);
  const expense = [...expenseByKind.values()].reduce((s, v) => s + v, 0);
  return {
    window: { from: win.from, to: win.to },
    incomeLines: [...byKind.entries()].map(([kind, amount]) => ({ kind, amountToman: amount })),
    expenseLines: [...expenseByKind.entries()].map(([kind, amount]) => ({ kind, amountToman: amount })),
    totalIncomeToman: income,
    totalExpenseToman: expense,
    netToman: income - expense,
  };
}

export async function balanceSheet(asOf?: string) {
  const to = asOf ? new Date(asOf.length === 10 ? `${asOf}T23:59:59.999Z` : asOf) : new Date();
  const entries = await db.ledgerEntry.findMany({
    where: { txn: { status: { in: ["posted", "reversed"] }, date: { lte: to } } },
    include: { account: { select: { code: true, nameFa: true, classification: true, normalSide: true, kind: true } } },
  });
  const lines = new Map<string, { code: string; nameFa: string; classification: string; kind: string; balanceToman: number }>();
  for (const e of entries) {
    const normalDebit = ["asset", "expense"].includes(e.account.classification);
    const delta = normalDebit ? e.debitToman - e.creditToman : e.creditToman - e.debitToman;
    if (e.account.classification === "income" || e.account.classification === "expense") continue; // folded into net assets
    const key = e.account.code;
    const prev = lines.get(key);
    if (prev) prev.balanceToman += delta;
    else lines.set(key, { code: e.account.code, nameFa: e.account.nameFa, classification: e.account.classification, kind: e.account.kind, balanceToman: delta });
  }
  const rows = [...lines.values()];
  const assets = rows.filter((r) => r.classification === "asset");
  const liabilities = rows.filter((r) => r.classification === "liability");
  const equity = rows.filter((r) => r.classification === "equity");
  const totalAssets = assets.reduce((s, r) => s + r.balanceToman, 0);
  const totalLiabilities = liabilities.reduce((s, r) => s + r.balanceToman, 0);
  const totalEquity = equity.reduce((s, r) => s + r.balanceToman, 0);
  // net result folds into net assets (income − expense to date)
  const income = entries.filter((e) => e.account.classification === "income").reduce((s, e) => s + e.creditToman - e.debitToman, 0);
  const expense = entries.filter((e) => e.account.classification === "expense").reduce((s, e) => s + e.debitToman - e.creditToman, 0);
  const retained = income - expense;
  return {
    asOf: to,
    assets,
    liabilities,
    equity,
    retainedResultToman: retained,
    totalAssetsToman: totalAssets,
    totalLiabilitiesToman: totalLiabilities,
    totalEquityToman: totalEquity + retained,
    balanced: totalAssets === totalLiabilities + totalEquity + retained,
  };
}

export async function cashFlow(from?: string, to?: string) {
  const win = windowOf(from, to);
  const entries = await postedEntries(win);
  const bankAccountIds = new Set(
    (await db.financeAccount.findMany({ where: { kind: { in: ["bank", "cash", "gateway_clearing"] } }, select: { id: true } })).map((a) => a.id),
  );
  let inflow = 0;
  let outflow = 0;
  const flows: Array<{ kind: string; direction: "in" | "out"; amountToman: number; refNo: string | null; date: Date; description: string }> = [];
  for (const e of entries) {
    if (!bankAccountIds.has(e.accountId)) continue;
    const net = e.debitToman - e.creditToman;
    if (net === 0) continue;
    flows.push({
      kind: e.txn.kind,
      direction: net > 0 ? "in" : "out",
      amountToman: Math.abs(net),
      refNo: e.txn.txnNo,
      date: e.txn.date,
      description: e.txn.description,
    });
    if (net > 0) inflow += net;
    else outflow += -net;
  }
  return {
    window: { from: win.from, to: win.to },
    inflowToman: inflow,
    outflowToman: outflow,
    netToman: inflow - outflow,
    flows: flows.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 400),
  };
}

// ---------------------------------------------------------------------------
// Operational reports
// ---------------------------------------------------------------------------
export async function donationReport(from?: string, to?: string) {
  const win = windowOf(from, to);
  const [byType, byChannel, totals, inKind] = await Promise.all([
    db.donation.groupBy({ by: ["type"], where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, donatedAt: { gte: win.from, lte: win.to } }, _sum: { amountToman: true }, _count: true }),
    db.donation.groupBy({ by: ["channel"], where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, donatedAt: { gte: win.from, lte: win.to } }, _sum: { amountToman: true }, _count: true }),
    db.donation.aggregate({ where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, donatedAt: { gte: win.from, lte: win.to } }, _sum: { amountToman: true, refundedToman: true }, _count: true }),
    db.donation.findMany({ where: { isMonetary: false, donatedAt: { gte: win.from, lte: win.to } }, select: { inKindDescription: true, inKindValueToman: true } }),
  ]);
  return {
    window: { from: win.from, to: win.to },
    byType: byType.map((r) => ({ type: r.type, amountToman: r._sum.amountToman ?? 0, count: r._count })),
    byChannel: byChannel.map((r) => ({ channel: r.channel, amountToman: r._sum.amountToman ?? 0, count: r._count })),
    totalToman: totals._sum.amountToman ?? 0,
    refundedToman: totals._sum.refundedToman ?? 0,
    count: totals._count,
    inKind: { count: inKind.length, estimatedValueToman: inKind.reduce((s, r) => s + (r.inKindValueToman ?? 0), 0) },
  };
}

export async function campaignReport(from?: string, to?: string) {
  const win = windowOf(from, to);
  const campaigns = await db.campaign.findMany({
    where: { deletedAt: null, createdAt: { lte: win.to } },
    select: { id: true, campaignNo: true, titleFa: true, status: true, goalAmountToman: true },
  });
  const allocations = await db.donationAllocation.groupBy({
    by: ["campaignId"],
    where: { targetType: "campaign", createdAt: { lte: win.to } },
    _sum: { amountToman: true },
  });
  const byCampaign = new Map(allocations.map((a) => [a.campaignId, a._sum.amountToman ?? 0]));
  const rows = campaigns.map((c) => {
    const collected = Math.max(0, byCampaign.get(c.id) ?? 0);
    return {
      campaignNo: c.campaignNo,
      titleFa: c.titleFa,
      status: c.status,
      goalToman: c.goalAmountToman,
      collectedToman: collected,
      percent: c.goalAmountToman > 0 ? Math.min(100, Math.round((collected / c.goalAmountToman) * 100)) : null,
    };
  });
  return { window: { from: win.from, to: win.to }, campaigns: rows, totalCollectedToman: rows.reduce((s, r) => s + r.collectedToman, 0) };
}

export async function expenseReport(from?: string, to?: string) {
  const win = windowOf(from, to);
  const txns = await db.financialTransaction.findMany({
    where: { kind: "expense", status: "posted", date: { gte: win.from, lte: win.to } },
    include: { entries: { include: { account: { select: { code: true, nameFa: true, kind: true, classification: true } } } } },
    orderBy: { date: "asc" },
  });
  const byCategory = new Map<string, number>();
  for (const t of txns) {
    const key = t.category ?? t.entries.find((e) => e.account.classification === "expense")?.account.kind ?? "other";
    byCategory.set(key, (byCategory.get(key) ?? 0) + t.amountToman);
  }
  return {
    window: { from: win.from, to: win.to },
    totalToman: txns.reduce((s, t) => s + t.amountToman, 0),
    count: txns.length,
    byCategory: [...byCategory.entries()].map(([category, amountToman]) => ({ category, amountToman })),
    txns: txns.slice(0, 300).map((t) => ({ txnNo: t.txnNo, date: t.date, amountToman: t.amountToman, description: t.description, category: t.category })),
  };
}

export async function caseDisbursementReport(from?: string, to?: string) {
  const win = windowOf(from, to);
  const rows = await db.supportDisbursement.findMany({
    where: { createdAt: { gte: win.from, lte: win.to } },
    include: { theCase: { select: { caseNo: true, title: true } } },
    orderBy: { createdAt: "desc" },
  });
  const byStatus = new Map<string, { count: number; amountToman: number }>();
  for (const r of rows) {
    const prev = byStatus.get(r.status) ?? { count: 0, amountToman: 0 };
    byStatus.set(r.status, { count: prev.count + 1, amountToman: prev.amountToman + r.amountToman });
  }
  return {
    window: { from: win.from, to: win.to },
    rows: rows.slice(0, 300).map((r) => ({
      disbursementNo: r.disbursementNo,
      caseNo: r.theCase.caseNo,
      status: r.status,
      amountToman: r.amountToman,
      installmentNo: r.installmentNo,
      installmentCount: r.installmentCount,
      method: r.paymentMethod,
      paidAt: r.paidAt,
      referenceNo: r.referenceNo,
    })),
    byStatus: [...byStatus.entries()].map(([status, v]) => ({ status, ...v })),
    totalPaidToman: rows.filter((r) => r.status === "paid").reduce((s, r) => s + r.amountToman, 0),
  };
}

export async function producerPayoutReport(from?: string, to?: string) {
  const win = windowOf(from, to);
  const payouts = await db.producerPayout.findMany({
    where: { createdAt: { gte: win.from, lte: win.to } },
    include: { producer: { select: { producerNo: true, person: { select: { firstName: true, lastName: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  const byStatus = new Map<string, { count: number; amountToman: number }>();
  for (const p of payouts) {
    const prev = byStatus.get(p.status) ?? { count: 0, amountToman: 0 };
    byStatus.set(p.status, { count: prev.count + 1, amountToman: prev.amountToman + p.amountToman });
  }
  const entitlementAgg = await db.producerEntitlement.groupBy({ by: ["status"], _sum: { amountToman: true }, _count: true });
  return {
    window: { from: win.from, to: win.to },
    payouts: payouts.slice(0, 300).map((p) => ({
      payoutNo: p.payoutNo,
      producer: p.producer.producerNo,
      producerName: `${p.producer.person.firstName} ${p.producer.person.lastName}`.trim(),
      status: p.status,
      amountToman: p.amountToman,
      method: p.method,
      paidAt: p.paidAt,
    })),
    byStatus: [...byStatus.entries()].map(([status, v]) => ({ status, ...v })),
    entitlements: entitlementAgg.map((e) => ({ status: e.status, amountToman: e._sum.amountToman ?? 0, count: e._count })),
    totalPaidToman: payouts.filter((p) => p.status === "paid").reduce((s, p) => s + p.amountToman, 0),
  };
}

export async function bankReconciliationReport() {
  const banks = await db.bankAccount.findMany({ where: { status: "active" }, include: { financeAccount: { select: { code: true } } } });
  const rows: Array<{ bankAccountId: string; labelFa: string; bankName: string; bookBalanceToman: number; statementBalanceToman: number; diffToman: number; unmatched: number; matched: number; ignored: number }> = [];
  for (const b of banks) {
    const [bookAgg, lines] = await Promise.all([
      db.ledgerEntry.aggregate({ where: { accountId: b.accountId, txn: { status: { in: ["posted", "reversed"] } } }, _sum: { debitToman: true, creditToman: true } }),
      db.bankStatementLine.findMany({ where: { bankAccountId: b.id } }),
    ]);
    const bookBalance = b.openingBalanceToman + (bookAgg._sum.debitToman ?? 0) - (bookAgg._sum.creditToman ?? 0);
    const statementNet = lines.reduce((s, l) => s + (l.status === "ignored" ? 0 : l.direction === "in" ? l.amountToman : -l.amountToman), 0);
    const statementBalance = b.openingBalanceToman + statementNet;
    rows.push({
      bankAccountId: b.id,
      labelFa: b.labelFa,
      bankName: b.bankName,
      bookBalanceToman: bookBalance,
      statementBalanceToman: statementBalance,
      diffToman: bookBalance - statementBalance,
      unmatched: lines.filter((l) => l.status === "unmatched").length,
      matched: lines.filter((l) => l.status === "matched").length,
      ignored: lines.filter((l) => l.status === "ignored").length,
    });
  }
  return { banks: rows, allReconciled: rows.every((r) => r.unmatched === 0 && r.diffToman === 0) };
}

export async function generalLedger(from?: string, to?: string, accountCode?: string) {
  const win = windowOf(from, to);
  const entries = await db.ledgerEntry.findMany({
    where: {
      txn: { status: { in: ["posted", "reversed"] }, date: { gte: win.from, lte: win.to } },
      ...(accountCode ? { account: { code: accountCode } } : {}),
    },
    include: {
      account: { select: { code: true, nameFa: true, classification: true } },
      txn: { select: { txnNo: true, date: true, description: true, kind: true, refNo: true } },
    },
    orderBy: [{ createdAt: "asc" }],
  });
  return {
    window: { from: win.from, to: win.to },
    rows: entries.slice(0, 600).map((e) => ({
      txnNo: e.txn.txnNo,
      date: e.txn.date,
      accountCode: e.account.code,
      accountNameFa: e.account.nameFa,
      debitToman: e.debitToman,
      creditToman: e.creditToman,
      description: e.txn.description,
      refNo: e.txn.refNo,
    })),
    totalDebitToman: entries.reduce((s, e) => s + e.debitToman, 0),
    totalCreditToman: entries.reduce((s, e) => s + e.creditToman, 0),
  };
}

export async function periodComparison() {
  const now = new Date();
  const thisYearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const prevYearStart = new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 1));
  const prevYearEnd = new Date(Date.UTC(now.getUTCFullYear() - 1, 11, 31, 23, 59, 59));
  const [cur, prev] = await Promise.all([
    incomeStatement(thisYearStart.toISOString(), now.toISOString()),
    incomeStatement(prevYearStart.toISOString(), prevYearEnd.toISOString()),
  ]);
  return {
    current: { window: cur.window, incomeToman: cur.totalIncomeToman, expenseToman: cur.totalExpenseToman, netToman: cur.netToman },
    previous: { window: prev.window, incomeToman: prev.totalIncomeToman, expenseToman: prev.totalExpenseToman, netToman: prev.netToman },
    change: {
      incomeToman: cur.totalIncomeToman - prev.totalIncomeToman,
      expenseToman: cur.totalExpenseToman - prev.totalExpenseToman,
      netToman: cur.netToman - prev.netToman,
    },
  };
}

export async function runReport(kind: ReportKind, from?: string, to?: string) {
  switch (kind) {
    case "income_statement": return incomeStatement(from, to);
    case "balance_sheet": return balanceSheet(to);
    case "cash_flow": return cashFlow(from, to);
    case "donations": return donationReport(from, to);
    case "campaigns": return campaignReport(from, to);
    case "expenses": return expenseReport(from, to);
    case "case_disbursements": return caseDisbursementReport(from, to);
    case "producer_payouts": return producerPayoutReport(from, to);
    case "bank_reconciliation": return bankReconciliationReport();
    case "general_ledger": return generalLedger(from, to);
    case "period_comparison": return periodComparison();
    default: throw errors.validation("Unknown report kind");
  }
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------
export function reportToCsv(kind: ReportKind, data: unknown): string {
  const rows: string[][] = [];
  const esc = (v: unknown): string => {
    const s = v instanceof Date ? v.toISOString() : String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  if (kind === "general_ledger") {
    const d = data as Awaited<ReturnType<typeof generalLedger>>;
    rows.push(["txnNo", "date", "accountCode", "accountNameFa", "debitToman", "creditToman", "description", "refNo"]);
    for (const r of d.rows) rows.push([r.txnNo, r.date.toISOString(), r.accountCode, r.accountNameFa, String(r.debitToman), String(r.creditToman), r.description, r.refNo ?? ""]);
    rows.push(["", "", "", "TOTAL", String(d.totalDebitToman), String(d.totalCreditToman), "", ""]);
  } else if (kind === "case_disbursements") {
    const d = data as Awaited<ReturnType<typeof caseDisbursementReport>>;
    rows.push(["disbursementNo", "caseNo", "status", "amountToman", "installment", "method", "paidAt", "referenceNo"]);
    for (const r of d.rows) rows.push([r.disbursementNo, r.caseNo, r.status, String(r.amountToman), `${r.installmentNo}/${r.installmentCount ?? "-"}`, r.method, r.paidAt?.toISOString() ?? "", r.referenceNo ?? ""]);
    rows.push(["", "", "TOTAL_PAID", String(d.totalPaidToman), "", "", "", ""]);
  } else if (kind === "producer_payouts") {
    const d = data as Awaited<ReturnType<typeof producerPayoutReport>>;
    rows.push(["payoutNo", "producer", "producerName", "status", "amountToman", "method", "paidAt"]);
    for (const r of d.payouts) rows.push([r.payoutNo, r.producer, r.producerName, r.status, String(r.amountToman), r.method, r.paidAt?.toISOString() ?? ""]);
    rows.push(["", "", "", "TOTAL_PAID", String(d.totalPaidToman), "", ""]);
  } else if (kind === "donations") {
    const d = data as Awaited<ReturnType<typeof donationReport>>;
    rows.push(["type", "count", "amountToman"]);
    for (const r of d.byType) rows.push([r.type, String(r.count), String(r.amountToman)]);
    rows.push(["TOTAL", String(d.count), String(d.totalToman)]);
  } else {
    const d = data as Record<string, unknown>;
    for (const [k, v] of Object.entries(d)) {
      if (typeof v !== "object" || v === null) rows.push([k, esc(v)]);
      else if (Array.isArray(v) && v.length && typeof v[0] === "object") {
        const first = v[0] as Record<string, unknown>;
        rows.push([]);
        rows.push([k]);
        rows.push(Object.keys(first));
        for (const item of v as Record<string, unknown>[]) rows.push(Object.values(item).map(esc));
      } else rows.push([k, JSON.stringify(v)]);
    }
  }
  return "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\n");
}
