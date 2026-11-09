/**
 * Fundraising reports (Stage 3 §11) — aggregates only, permission-gated reads.
 * Donations by period / campaign / case, retention, recurring stats, corporate
 * contributions, restricted vs unrestricted, gateway reconciliation, refunds.
 * Only VERIFIED monetary donations count toward money reports; in-kind is
 * reported separately (clear monetary vs non-monetary distinction).
 */
import { db } from "@/lib/db";
import { campaignCollected } from "@/modules/donations/allocations.service";

const moneyWhere = { status: "verified", isMonetary: true } as const;

export interface PeriodPoint {
  bucket: string; // YYYY-MM
  totalToman: number;
  count: number;
}

export async function donationsByPeriod(from: Date, to: Date): Promise<PeriodPoint[]> {
  const donations = await db.donation.findMany({
    where: { ...moneyWhere, donatedAt: { gte: from, lte: to } },
    select: { amountToman: true, donatedAt: true },
  });
  const map = new Map<string, PeriodPoint>();
  for (const d of donations) {
    const key = `${d.donatedAt.getUTCFullYear()}-${String(d.donatedAt.getUTCMonth() + 1).padStart(2, "0")}`;
    const cur = map.get(key) ?? { bucket: key, totalToman: 0, count: 0 };
    cur.totalToman += d.amountToman;
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => a.bucket.localeCompare(b.bucket));
}

export async function donationsByCampaign(from?: Date, to?: Date) {
  const campaigns = await db.campaign.findMany({
    where: { deletedAt: null },
    select: { id: true, campaignNo: true, titleFa: true, status: true, goalAmountToman: true },
    orderBy: { createdAt: "desc" },
  });
  return Promise.all(
    campaigns.map(async (c) => {
      const where = {
        campaignId: c.id,
        ...moneyWhere,
        ...(from || to ? { donatedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      };
      const agg = await db.donation.aggregate({ where, _sum: { amountToman: true }, _count: true });
      const collected = await campaignCollected(c.id);
      return {
        id: c.id,
        campaignNo: c.campaignNo,
        titleFa: c.titleFa,
        status: c.status,
        goalAmountToman: c.goalAmountToman,
        collectedToman: collected,
        directDonationToman: agg._sum.amountToman ?? 0,
        donationCount: agg._count,
      };
    }),
  );
}

export async function donationsByCase(from?: Date, to?: Date) {
  const rows = await db.donationAllocation.groupBy({
    by: ["caseId"],
    where: { targetType: "case", caseId: { not: null }, ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) },
    _sum: { amountToman: true },
    _count: true,
  });
  const cases = await db.supportCase.findMany({
    where: { id: { in: rows.map((r) => r.caseId!).filter(Boolean) } },
    select: { id: true, caseNo: true, title: true, status: true, beneficiary: { select: { person: { select: { firstName: true, lastName: true } } } } },
  });
  const byId = new Map(cases.map((c) => [c.id, c]));
  return rows
    .filter((r) => r.caseId)
    .map((r) => {
      const c = byId.get(r.caseId!)!;
      return {
        caseId: r.caseId!,
        caseNo: c?.caseNo ?? "—",
        title: c?.title ?? "—",
        beneficiaryName: c ? `${c.beneficiary.person.firstName} ${c.beneficiary.person.lastName}` : "—",
        status: c?.status ?? "—",
        allocatedToman: r._sum.amountToman ?? 0,
        allocationCount: r._count,
      };
    })
    .sort((a, b) => b.allocatedToman - a.allocatedToman)
    .slice(0, 50);
}

/** Repeat-donor retention: donors active in both the current and previous year. */
export async function donorRetention() {
  const now = new Date();
  const thisYearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const lastYearStart = new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 1));
  const [thisYearDonors, lastYearDonors] = await Promise.all([
    db.donation.findMany({ where: { ...moneyWhere, donatedAt: { gte: thisYearStart }, donorProfileId: { not: null } }, select: { donorProfileId: true }, distinct: ["donorProfileId"] }),
    db.donation.findMany({ where: { ...moneyWhere, donatedAt: { gte: lastYearStart, lt: thisYearStart }, donorProfileId: { not: null } }, select: { donorProfileId: true }, distinct: ["donorProfileId"] }),
  ]);
  const thisSet = new Set(thisYearDonors.map((d) => d.donorProfileId!));
  const lastSet = new Set(lastYearDonors.map((d) => d.donorProfileId!));
  let retained = 0;
  for (const id of lastSet) if (thisSet.has(id)) retained++;
  return {
    thisYearDonors: thisSet.size,
    lastYearDonors: lastSet.size,
    retainedDonors: retained,
    retentionPercent: lastSet.size > 0 ? Math.round((retained / lastSet.size) * 100) : null,
  };
}

export async function recurringStats() {
  const [active, paused, cancelled, completed, byFreq, plannedMonthly] = await Promise.all([
    db.recurringDonationPlan.count({ where: { status: "active" } }),
    db.recurringDonationPlan.count({ where: { status: "paused" } }),
    db.recurringDonationPlan.count({ where: { status: "cancelled" } }),
    db.recurringDonationPlan.count({ where: { status: "completed" } }),
    db.recurringDonationPlan.groupBy({ by: ["frequency"], where: { status: "active" }, _count: true, _sum: { amountToman: true } }),
    db.recurringDonationPlan.aggregate({ where: { status: "active", frequency: "monthly" }, _sum: { amountToman: true }, _count: true }),
  ]);
  const charges = await db.donation.findMany({
    where: { type: "recurring", ...moneyWhere },
    select: { amountToman: true, donatedAt: true },
    orderBy: { donatedAt: "desc" },
    take: 500,
  });
  return {
    plans: { active, paused, cancelled, completed },
    byFrequency: byFreq.map((f) => ({ frequency: f.frequency, count: f._count, monthlyToman: f._sum.amountToman ?? 0 })),
    monthlyRecurringToman: plannedMonthly._sum.amountToman ?? 0,
    monthlyRecurringCount: plannedMonthly._count,
    recentCharges: charges.slice(0, 10),
  };
}

export async function corporateContributions() {
  const sponsors = await db.corporateSponsor.findMany({
    where: { deletedAt: null },
    select: { id: true, sponsorCode: true, nameFa: true, status: true },
  });
  return Promise.all(
    sponsors.map(async (s) => {
      const agg = await db.donation.aggregate({
        where: { sponsorId: s.id, ...moneyWhere },
        _sum: { amountToman: true },
        _count: true,
      });
      const contracts = await db.sponsorContract.aggregate({
        where: { sponsorId: s.id, status: { not: "terminated" } },
        _sum: { totalCommittedToman: true },
        _count: true,
      });
      return {
        id: s.id,
        sponsorCode: s.sponsorCode,
        nameFa: s.nameFa,
        status: s.status,
        donatedToman: agg._sum.amountToman ?? 0,
        donationCount: agg._count,
        committedToman: contracts._sum.totalCommittedToman ?? 0,
        contractCount: contracts._count,
      };
    }),
  );
}

export async function restrictedVsUnrestricted(from?: Date, to?: Date) {
  const rows = await db.donation.groupBy({
    by: ["restriction"],
    where: { ...moneyWhere, ...(from || to ? { donatedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) },
    _sum: { amountToman: true },
    _count: true,
  });
  const inKind = await db.donation.aggregate({
    where: { status: "verified", isMonetary: false, ...(from || to ? { donatedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) },
    _sum: { inKindValueToman: true },
    _count: true,
  });
  return {
    monetary: rows.map((r) => ({ restriction: r.restriction, totalToman: r._sum.amountToman ?? 0, count: r._count })),
    inKind: { estimatedValueToman: inKind._sum.inKindValueToman ?? 0, count: inKind._count },
  };
}

export async function reconciliationReport(from: Date, to: Date) {
  const txs = await db.paymentTransaction.findMany({
    where: { initiatedAt: { gte: from, lte: to } },
    select: { id: true, status: true, amountToman: true, gateway: true, donationId: true, donation: { select: { donationNo: true, status: true } } },
  });
  const byStatus = new Map<string, { count: number; totalToman: number }>();
  for (const t of txs) {
    const cur = byStatus.get(t.status) ?? { count: 0, totalToman: 0 };
    cur.count++;
    cur.totalToman += t.amountToman;
    byStatus.set(t.status, cur);
  }
  const mismatches: Array<{ txId: string; donationNo: string | null; issue: string }> = [];
  for (const t of txs) {
    // Stage 4 (D-020): transactions are subject-aware — order-subject rows have
    // no donation, so donation-side consistency checks apply only to donations.
    const donationNo = t.donation?.donationNo ?? null;
    if (t.status === "success" && t.donationId && t.donation && t.donation.status !== "verified") mismatches.push({ txId: t.id, donationNo, issue: "tx success but donation not verified" });
    if (t.status === "failed" && t.donationId && t.donation && t.donation.status === "verified") mismatches.push({ txId: t.id, donationNo, issue: "tx failed but donation verified" });
    if (["initiated", "redirected"].includes(t.status)) mismatches.push({ txId: t.id, donationNo, issue: "transaction still open past window" });
  }
  const batches = await db.reconciliationBatch.findMany({ where: { createdAt: { gte: from, lte: to } }, orderBy: { createdAt: "desc" } });
  return {
    window: { from, to },
    transactions: [...byStatus.entries()].map(([status, v]) => ({ status, ...v })),
    mismatchCount: mismatches.length,
    mismatches: mismatches.slice(0, 50),
    batches,
  };
}

export async function refundReport(from: Date, to: Date) {
  const [processed, pending] = await Promise.all([
    db.refund.findMany({
      where: { status: "processed", processedAt: { gte: from, lte: to } },
      include: { donation: { select: { donationNo: true } } },
      orderBy: { processedAt: "desc" },
    }),
    db.refund.findMany({ where: { status: { in: ["proposed", "approved"] } }, include: { donation: { select: { donationNo: true } } }, orderBy: { proposedAt: "desc" } }),
  ]);
  return {
    processedToman: processed.reduce((a, r) => a + r.amountToman, 0),
    processedCount: processed.length,
    processed,
    pending,
  };
}
