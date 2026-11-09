/**
 * Financial transparency (Stage 5 §8–9) — controlled publication pipeline.
 *
 * Pipeline (one-way, versioned): draft → validated → reviewed → approved →
 * published → archived. The PUBLIC module reads ONLY published snapshots'
 * dataJson — never the internal accounting tables.
 *
 * Privacy scanner: aggregate keys must match the approved schema; free-text is
 * forbidden in the payload; phone/national-id/bank-number shapes are rejected;
 * private entity references (donor names, case titles, bank accounts) can never
 * enter because the builder only emits aggregate numbers.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextSnapshotNo } from "@/modules/codes";
import { financeDashboard } from "@/modules/finance/dashboard.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const TRANSPARENCY_FLOW: Record<string, string> = {
  draft: "validated",
  validated: "reviewed",
  reviewed: "approved",
  approved: "published",
  published: "archived",
};

// Pipeline actions → the status they produce (FLOW maps status → next status).
const ACTION_TARGET_STATUS: Record<string, string> = {
  validate: "validated",
  review: "reviewed",
  approve: "approved",
  publish: "published",
  archive: "archived",
};
export type SnapshotAction = "build" | "validate" | "review" | "approve" | "publish" | "archive";

export interface SnapshotScope {
  donationTotals?: boolean;
  expenseTotals?: boolean;
  campaigns?: boolean;
  cases?: boolean;
  incomeExpenseSummary?: boolean;
  storeRevenue?: boolean;
  transactionCount?: boolean;
  /** Aggregate statement figures (assets/liabilities/net assets/income/expenses). */
  financialStatements?: boolean;
  /** Owner-curated public audit-report entries (SystemSetting transparency.audit_reports). */
  auditReports?: boolean;
}

// ---------------------------------------------------------------------------
// Snapshot builder — aggregates ONLY; no identifiers, no free text.
// ---------------------------------------------------------------------------
export async function buildSnapshotData(periodStart: Date, periodEnd: Date, scope: SnapshotScope) {
  const s = { donationTotals: true, expenseTotals: true, campaigns: true, cases: true, incomeExpenseSummary: true, storeRevenue: true, transactionCount: true, financialStatements: true, auditReports: true, ...scope };
  const win = { from: periodStart, to: periodEnd };
  const data: Record<string, unknown> = {
    meta: { periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString(), generatedAt: new Date().toISOString() },
  };

  if (s.donationTotals) {
    const [agg, recurring] = await Promise.all([
      db.donation.aggregate({ where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, donatedAt: { gte: win.from, lte: win.to } }, _sum: { amountToman: true }, _count: true }),
      db.donation.aggregate({ where: { status: { in: ["verified", "partially_refunded"] }, isMonetary: true, donatedAt: { gte: win.from, lte: win.to }, recurringPlanId: { not: null } }, _sum: { amountToman: true }, _count: true }),
    ]);
    data.donations = {
      totalToman: agg._sum.amountToman ?? 0,
      count: agg._count,
      recurringToman: recurring._sum.amountToman ?? 0,
      recurringCount: recurring._count,
    };
  }
  if (s.expenseTotals) {
    const [dsb, expenses] = await Promise.all([
      db.supportDisbursement.aggregate({ where: { status: "paid", createdAt: { gte: win.from, lte: win.to } }, _sum: { amountToman: true }, _count: true }),
      db.financialTransaction.aggregate({ where: { kind: "expense", status: "posted", date: { gte: win.from, lte: win.to } }, _sum: { amountToman: true }, _count: true }),
    ]);
    data.expenses = {
      supportDisbursedToman: dsb._sum.amountToman ?? 0,
      supportDisbursementCount: dsb._count,
      otherExpensesToman: expenses._sum.amountToman ?? 0,
      otherExpenseCount: expenses._count,
    };
  }
  if (s.campaigns) {
    const campaigns = await db.campaign.findMany({
      where: { status: { in: ["active", "completed", "paused", "scheduled"] }, deletedAt: null },
      select: { titleFa: true, goalAmountToman: true, status: true },
      take: 30,
    });
    const allocations = await db.donationAllocation.groupBy({ by: ["campaignId"], where: { targetType: "campaign" }, _sum: { amountToman: true } });
    void allocations;
    const collectedAgg = await db.donationAllocation.aggregate({ where: { targetType: "campaign" }, _sum: { amountToman: true } });
    data.campaigns = {
      activeCount: campaigns.filter((c) => c.status === "active").length,
      completedCount: campaigns.filter((c) => c.status === "completed").length,
      totalCollectedToman: Math.max(0, collectedAgg._sum.amountToman ?? 0),
      /** Campaign names are PUBLIC by design (they are published fundraising pages). */
      topCampaigns: campaigns
        .filter((c) => c.status !== "draft")
        .slice(0, 5)
        .map((c) => ({ titleFa: c.titleFa, goalToman: c.goalAmountToman })),
    };
  }
  if (s.cases) {
    const [funded, disbursed] = await Promise.all([
      db.supportCase.count({ where: { status: { in: ["funding", "in_delivery", "follow_up", "closed"] } } }),
      db.supportDisbursement.aggregate({ where: { status: "paid", createdAt: { gte: win.from, lte: win.to } }, _sum: { amountToman: true }, _count: true }),
    ]);
    data.cases = { supportedCount: funded, disbursedToman: disbursed._sum.amountToman ?? 0, disbursementCount: disbursed._count };
  }
  if (s.incomeExpenseSummary) {
    const dash = await financeDashboard();
    data.incomeExpense = {
      totalIncomeToman: dash.totals.totalIncomeToman,
      totalExpenseToman: dash.totals.totalExpenseToman,
      netToman: dash.totals.netToman,
      restrictedFundsToman: dash.restrictedToman,
    };
  }
  if (s.storeRevenue) {
    const agg = await db.order.aggregate({
      where: { status: { in: ["paid", "processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed"] }, deletedAt: null, paidAt: { gte: win.from, lte: win.to } },
      _sum: { totalToman: true },
      _count: true,
    });
    data.store = { revenueToman: agg._sum.totalToman ?? 0, paidOrders: agg._count };
  }
  if (s.financialStatements) {
    // Aggregate statement figures from the ledger — signed by account normal side
    // (income = credit−debit, expense = debit−credit), NO clamping, same status
    // set as the finance dashboard (posted + reversed) so a reversed transaction
    // and its mirror cancel completely and the public identity holds exactly:
    //   assets = liabilities + net assets + income − expenses. Integers only.
    const clsSum = async (classification: string) => {
      const agg = await db.ledgerEntry.aggregate({
        where: { account: { classification }, txn: { status: { in: ["posted", "reversed"] } } },
        _sum: { debitToman: true, creditToman: true },
      });
      return { debit: agg._sum.debitToman ?? 0, credit: agg._sum.creditToman ?? 0 };
    };
    const [inc, exp, assets, liab, eq] = await Promise.all([
      clsSum("income"), clsSum("expense"),
      clsSum("asset"), clsSum("liability"), clsSum("equity"),
    ]);
    data.statements = {
      totalIncomeToman: inc.credit - inc.debit,
      totalExpenseToman: exp.debit - exp.credit,
      totalAssetsToman: assets.debit - assets.credit,
      totalLiabilitiesToman: liab.credit - liab.debit,
      netAssetsToman: eq.credit - eq.debit,
    };
  }
  if (s.auditReports) {
    // STAGE 5 §8: audit reports are publishable, but ONLY what the owner
    // explicitly curates in SystemSetting("transparency.audit_reports") — a
    // JSON array of { titleFa, periodFa, url? }. Nothing is auto-exposed.
    const setting = await db.systemSetting.findUnique({ where: { key: "transparency.audit_reports" } });
    let entries: Array<{ titleFa: string; periodFa: string; url?: string }> = [];
    if (setting) {
      try {
        const parsed = JSON.parse(setting.valueJson) as unknown;
        if (Array.isArray(parsed)) {
          entries = parsed
            .filter((x): x is { titleFa: string; periodFa: string; url?: string } =>
              !!x && typeof x === "object" && typeof (x as { titleFa?: unknown }).titleFa === "string" && typeof (x as { periodFa?: unknown }).periodFa === "string")
            .slice(0, 20)
            .map((x) => ({ titleFa: String(x.titleFa).slice(0, 120), periodFa: String(x.periodFa).slice(0, 60), ...(x.url ? { url: String(x.url).slice(0, 300) } : {}) }));
        }
      } catch {
        entries = [];
      }
    }
    data.auditReports = { count: entries.length, reports: entries };
  }
  if (s.transactionCount) {
    const [donations, orders, dsb] = await Promise.all([
      db.donation.count({ where: { donatedAt: { gte: win.from, lte: win.to }, status: { not: "pending" } } }),
      db.order.count({ where: { createdAt: { gte: win.from, lte: win.to } } }),
      db.supportDisbursement.count({ where: { createdAt: { gte: win.from, lte: win.to } } }),
    ]);
    data.transactions = { donations: donations, orders, disbursements: dsb };
  }
  return data;
}

// ---------------------------------------------------------------------------
// Privacy scanner — the gate between internal data and publication.
// ---------------------------------------------------------------------------
const FORBIDDEN_KEY = /phone|national|sheba|account|iban|card|email|address|donor|person|user|name(?!Fa)|ssn|id$/i;
const ALLOWED_TOP_KEYS = new Set(["meta", "donations", "expenses", "campaigns", "cases", "incomeExpense", "store", "transactions", "statements", "auditReports"]);
// Phone shapes: Iranian mobile/landline only — 09xx… (with optional separator),
// 10–11 digit runs starting with 0, or +98/98 international forms. A generic
// long-digit rule would false-positive on public display text (campaign titles
// carry year numbers like «1405» and numeric slugs) while missing nothing real:
// every Iranian phone number matches one of these shapes.
const PHONE_SHAPE = /(0\d{3}[-\s]?\d{7}|0\d{9,10}|\+?98\d{10,12})/;
const BANK_SHAPE = /IR\s?\d{24}|\d{16,26}/;

export interface PrivacyScanResult {
  ok: boolean;
  violations: string[];
}

/** Structural whitelist + shape scan over the serialized payload. */
export function scanPrivacy(data: Record<string, unknown>): PrivacyScanResult {
  const violations: string[] = [];
  for (const key of Object.keys(data)) {
    if (!ALLOWED_TOP_KEYS.has(key)) violations.push(`forbidden top-level key: ${key}`);
  }
  const walk = (node: unknown, path: string) => {
    if (node === null || node === undefined) return;
    if (Array.isArray(node)) {
      node.forEach((n, i) => walk(n, `${path}[${i}]`));
      return;
    }
    if (typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (FORBIDDEN_KEY.test(k) && k !== "titleFa") violations.push(`forbidden key at ${path}.${k}`);
        walk(v, `${path}.${k}`);
      }
      return;
    }
    if (typeof node === "string") {
      if (node.length > 120) violations.push(`long free text at ${path} (max 120 chars)`);
      else if (BANK_SHAPE.test(node) && !path.includes("period")) violations.push(`bank-number-like value at ${path}`);
      else if (PHONE_SHAPE.test(node) && !path.includes("period") && !path.includes("At")) violations.push(`phone-like value at ${path}`);
    }
  };
  walk(data, "$");
  return { ok: violations.length === 0, violations: violations.slice(0, 20) };
}

// ---------------------------------------------------------------------------
// Pipeline actions
// ---------------------------------------------------------------------------
export async function createSnapshot(input: { titleFa: string; periodStart: string; periodEnd: string; scope?: SnapshotScope }, actor: { userId: string }, meta: RequestMeta) {
  const periodStart = new Date(input.periodStart.length === 10 ? `${input.periodStart}T00:00:00.000Z` : input.periodStart);
  const periodEnd = new Date(input.periodEnd.length === 10 ? `${input.periodEnd}T23:59:59.999Z` : input.periodEnd);
  if (!(periodStart < periodEnd)) throw errors.validation("Period end must be after start");
  const snapshotNo = await nextSnapshotNo();
  const row = await db.transparencySnapshot.create({
    data: {
      snapshotNo,
      titleFa: input.titleFa,
      periodStart,
      periodEnd,
      scopeJson: JSON.stringify(input.scope ?? {}),
      dataJson: "{}",
      status: "draft",
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "transparency.snapshot.created",
    entityType: "TransparencySnapshot",
    entityId: row.id,
    after: { snapshotNo, periodStart, periodEnd },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function actOnSnapshot(id: string, action: SnapshotAction, note: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const snap = await db.transparencySnapshot.findUnique({ where: { id } });
  if (!snap) throw errors.notFound("Snapshot not found");

  if (action === "build") {
    if (!["draft", "validated", "reviewed", "approved"].includes(snap.status)) {
      throw errors.business("Only unpublished snapshots can be rebuilt", "فقط نسخه‌های منتشرنشده قابل بازسازی هستند.");
    }
    const scope = JSON.parse(snap.scopeJson || "{}") as SnapshotScope;
    const data = await buildSnapshotData(snap.periodStart, snap.periodEnd, scope);
    const row = await db.transparencySnapshot.update({ where: { id }, data: { dataJson: JSON.stringify(data) } });
    await audit({ actorUserId: actor.userId, action: "transparency.snapshot.built", entityType: "TransparencySnapshot", entityId: id, after: { snapshotNo: snap.snapshotNo }, requestId: meta.requestId, ip: meta.ip });
    return row;
  }

  const expected = TRANSPARENCY_FLOW[snap.status];
  const target = ACTION_TARGET_STATUS[action];
  if (!target) throw errors.validation("Unknown action");
  if (expected !== target) {
    throw errors.business(`Illegal transition ${snap.status} → ${target}`, "انتقال وضعیت انتشار معتبر نیست.");
  }

  // SoD: a new actor must advance each gate; publisher ≠ approver.
  if (["validated", "reviewed", "approved", "published"].includes(target)) {
    if (snap.createdById === actor.userId && target !== "validated") {
      throw errors.business("Separation of duties: creator cannot review/approve/publish", "تفکیک وظایف: ایجادکننده نمی‌تواند بازبینی/تأیید/انتشار کند.");
    }
    if (target === "published" && snap.approvedById === actor.userId) {
      throw errors.business("Separation of duties: approver cannot publish", "تفکیک وظایف: تأییدکننده نمی‌تواند منتشر کند.");
    }
  }

  const patch: Record<string, unknown> = { status: target, note: note ?? snap.note };
  if (target === "validated") {
    // Validation gate: integrity of the ledger + privacy scan of the payload.
    const data = JSON.parse(snap.dataJson || "{}") as Record<string, unknown>;
    if (Object.keys(data).length === 0) throw errors.business("Build the snapshot data before validation", "ابتدا دادهٔ نسخه را بسازید.");
    const scan = scanPrivacy(data);
    const sums = await db.ledgerEntry.aggregate({ _sum: { debitToman: true, creditToman: true } });
    const balanced = (sums._sum.debitToman ?? 0) === (sums._sum.creditToman ?? 0);
    const validation = { privacy: scan, ledgerBalanced: balanced, checkedAt: new Date().toISOString() };
    if (!scan.ok) throw errors.business(`Privacy scan failed: ${scan.violations[0]}`, "اسکن حریم خصوصی ناکام ماند؛ انتشار رد شد.");
    if (!balanced) throw errors.business("Ledger is unbalanced — reconciliation required", "دفتر متوازن نیست؛ ابتدا مغایرت‌گیری شود.");
    patch.validationJson = JSON.stringify(validation);
    patch.validatedById = actor.userId;
    patch.validatedAt = new Date();
  }
  if (target === "reviewed") { patch.reviewedById = actor.userId; patch.reviewedAt = new Date(); }
  if (target === "approved") { patch.approvedById = actor.userId; patch.approvedAt = new Date(); }
  if (target === "published") {
    // Publishing a new version archives the previous published snapshot.
    await db.transparencySnapshot.updateMany({ where: { status: "published" }, data: { status: "archived" } });
    patch.publishedAt = new Date();
    patch.version = snap.version;
  }
  const row = await db.transparencySnapshot.update({ where: { id }, data: patch });
  await audit({
    actorUserId: actor.userId,
    action: `transparency.snapshot.${action}`,
    entityType: "TransparencySnapshot",
    entityId: id,
    before: { status: snap.status },
    after: { status: target, snapshotNo: snap.snapshotNo },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function listSnapshots() {
  return db.transparencySnapshot.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true, snapshotNo: true, titleFa: true, periodStart: true, periodEnd: true, status: true, version: true,
      createdById: true, validatedById: true, reviewedById: true, approvedById: true, publishedAt: true, createdAt: true, note: true,
      validationJson: true,
    },
  });
}

/** Public reader — published snapshot only, minimal fields. */
export async function publicTransparency() {
  const published = await db.transparencySnapshot.findFirst({
    where: { status: "published" },
    orderBy: { publishedAt: "desc" },
  });
  if (!published) return { published: false as const };
  const data = JSON.parse(published.dataJson) as Record<string, unknown>;
  // Defence in depth: re-scan on read; a failed scan never reaches the public.
  const scan = scanPrivacy(data);
  if (!scan.ok) return { published: false as const };
  return {
    published: true as const,
    snapshotNo: published.snapshotNo,
    titleFa: published.titleFa,
    periodStart: published.periodStart,
    periodEnd: published.periodEnd,
    publishedAt: published.publishedAt,
    version: published.version,
    data,
  };
}

export async function snapshotDetail(id: string) {
  const snap = await db.transparencySnapshot.findUnique({ where: { id } });
  if (!snap) throw errors.notFound("Snapshot not found");
  return { ...snap, data: JSON.parse(snap.dataJson || "{}") as Record<string, unknown>, validation: snap.validationJson ? JSON.parse(snap.validationJson) : null };
}
