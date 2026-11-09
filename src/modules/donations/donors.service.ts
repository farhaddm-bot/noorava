/**
 * Donor management (Stage 3 §1) — profiles, giving history, totals, segments,
 * interactions, communication preferences, receipts.
 * Donor persona rides on the central Person registry (no duplicate accounts).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export interface DonorTotals {
  lifetimeToman: number;
  thisYearToman: number;
  donationCount: number;
  firstDonationAt: Date | null;
  lastDonationAt: Date | null;
  favoriteChannel: string | null;
  activeRecurringCount: number;
}

export async function donorTotals(donorProfileId: string): Promise<DonorTotals> {
  const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const [agg, yearAgg, first, channels, recurring] = await Promise.all([
    db.donation.aggregate({
      where: { donorProfileId, status: "verified", isMonetary: true },
      _sum: { amountToman: true },
      _count: true,
    }),
    db.donation.aggregate({
      where: { donorProfileId, status: "verified", isMonetary: true, donatedAt: { gte: yearStart } },
      _sum: { amountToman: true },
    }),
    db.donation.findFirst({ where: { donorProfileId, status: "verified" }, orderBy: { donatedAt: "asc" }, select: { donatedAt: true } }),
    db.donation.groupBy({
      by: ["channel"],
      where: { donorProfileId, status: "verified", isMonetary: true },
      _count: true,
      _sum: { amountToman: true },
    }),
    db.recurringDonationPlan.count({ where: { donorProfileId, status: "active" } }),
  ]);
  const last = await db.donation.findFirst({ where: { donorProfileId, status: "verified" }, orderBy: { donatedAt: "desc" }, select: { donatedAt: true } });
  const fav = [...channels].sort((a, b) => (b._sum.amountToman ?? 0) - (a._sum.amountToman ?? 0))[0];
  return {
    lifetimeToman: agg._sum.amountToman ?? 0,
    thisYearToman: yearAgg._sum.amountToman ?? 0,
    donationCount: agg._count,
    firstDonationAt: first?.donatedAt ?? null,
    lastDonationAt: last?.donatedAt ?? null,
    favoriteChannel: fav?.channel ?? null,
    activeRecurringCount: recurring,
  };
}

export async function listDonors(opts: { q?: string; segmentId?: string; page: number; pageSize: number }) {
  const where: Record<string, unknown> = {
    deletedAt: null,
    ...(opts.segmentId ? { segmentMemberships: { some: { segmentId: opts.segmentId } } } : {}),
  };
  if (opts.q) {
    where.OR = [
      { donorCode: { contains: opts.q } },
      { person: { OR: [{ firstName: { contains: opts.q } }, { lastName: { contains: opts.q } }, { phone: { contains: opts.q } }] } },
    ];
  }
  const [total, rows] = await Promise.all([
    db.donorProfile.count({ where }),
    db.donorProfile.findMany({
      where,
      include: { person: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } }, segmentMemberships: { include: { segment: { select: { nameFa: true } } } } },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  const withTotals = await Promise.all(
    rows.map(async (d) => {
      const totals = await donorTotals(d.id);
      return {
        id: d.id,
        donorCode: d.donorCode,
        nameFa: `${d.person.firstName} ${d.person.lastName}`,
        phone: d.person.phone,
        email: d.person.email,
        status: d.status,
        isAnonymousPublic: d.isAnonymousPublic,
        segments: d.segmentMemberships.map((m) => m.segment.nameFa),
        lifetimeToman: totals.lifetimeToman,
        donationCount: totals.donationCount,
        lastDonationAt: totals.lastDonationAt,
        activeRecurring: totals.activeRecurringCount,
      };
    }),
  );
  return { total, rows: withTotals.sort((a, b) => b.lifetimeToman - a.lifetimeToman) };
}

export async function getDonorDetail(donorProfileId: string) {
  const dp = await db.donorProfile.findUnique({
    where: { id: donorProfileId },
    include: {
      person: { select: { id: true, firstName: true, lastName: true, phone: true, email: true, address: true, preferredChannel: true } },
      segmentMemberships: { include: { segment: { select: { id: true, nameFa: true } } } },
      recurringPlans: { orderBy: { createdAt: "desc" }, select: { id: true, planNo: true, amountToman: true, frequency: true, status: true, nextChargeAt: true } },
    },
  });
  if (!dp || dp.deletedAt) throw errors.notFound("Donor not found");
  const [totals, donations, interactions, receipts] = await Promise.all([
    donorTotals(dp.id),
    db.donation.findMany({
      where: { donorProfileId: dp.id },
      include: { campaign: { select: { titleFa: true } }, receipt: { select: { receiptNo: true } } },
      orderBy: { donatedAt: "desc" },
      take: 50,
    }),
    db.interactionLog.findMany({ where: { personId: dp.personId }, orderBy: { occurredAt: "desc" }, take: 30 }),
    db.donationReceipt.findMany({ where: { donation: { donorProfileId: dp.id } }, orderBy: { issuedAt: "desc" }, take: 30 }),
  ]);
  // caseId is a logical ref — resolve case labels explicitly
  const caseIds = [...new Set(donations.map((d) => d.caseId).filter(Boolean))] as string[];
  const caseRows = caseIds.length
    ? await db.supportCase.findMany({ where: { id: { in: caseIds } }, select: { id: true, caseNo: true, title: true } })
    : [];
  const caseById = new Map(caseRows.map((c) => [c.id, c]));
  return {
    ...dp,
    totals,
    donations: donations.map((d) => ({ ...d, caseLabel: d.caseId ? caseById.get(d.caseId) ?? null : null })),
    interactions,
    receipts,
  };
}

export async function updateDonor(
  donorProfileId: string,
  patch: { status?: string; isAnonymousPublic?: boolean; communicationPrefs?: Record<string, unknown>; givingNotes?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const dp = await db.donorProfile.findUnique({ where: { id: donorProfileId } });
  if (!dp || dp.deletedAt) throw errors.notFound("Donor not found");
  const data: Record<string, unknown> = {};
  if (patch.status) data.status = patch.status;
  if (patch.isAnonymousPublic !== undefined) data.isAnonymousPublic = patch.isAnonymousPublic;
  if (patch.communicationPrefs !== undefined) data.communicationPrefsJson = JSON.stringify(patch.communicationPrefs);
  if (patch.givingNotes !== undefined) data.givingNotes = patch.givingNotes;
  const updated = await db.donorProfile.update({ where: { id: donorProfileId }, data });
  await audit({
    actorUserId: actor.userId,
    action: "donor.updated",
    entityType: "DonorProfile",
    entityId: donorProfileId,
    before: { status: dp.status, isAnonymousPublic: dp.isAnonymousPublic },
    after: { status: updated.status, isAnonymousPublic: updated.isAnonymousPublic },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return updated;
}

// ---------------------------------------------------------------------------
// Segments
// ---------------------------------------------------------------------------
export async function listSegments() {
  return db.donorSegment.findMany({
    where: { deletedAt: null },
    include: { _count: { select: { members: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function createSegment(nameFa: string, description: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  if (!nameFa?.trim()) throw errors.validation("nameFa required");
  const existing = await db.donorSegment.findUnique({ where: { nameFa: nameFa.trim() } });
  if (existing && !existing.deletedAt) throw errors.conflict("Segment name exists", "بخشی با این نام وجود دارد.");
  const segment = await db.donorSegment.create({ data: { nameFa: nameFa.trim(), description, createdById: actor.userId } });
  await audit({ actorUserId: actor.userId, action: "donor.segment_created", entityType: "DonorSegment", entityId: segment.id, after: { nameFa }, requestId: meta.requestId, ip: meta.ip });
  return segment;
}

export async function addDonorToSegment(segmentId: string, donorProfileId: string, actor: { userId: string }, meta: RequestMeta) {
  const [segment, dp] = await Promise.all([
    db.donorSegment.findUnique({ where: { id: segmentId } }),
    db.donorProfile.findUnique({ where: { id: donorProfileId } }),
  ]);
  if (!segment || segment.deletedAt) throw errors.notFound("Segment not found");
  if (!dp || dp.deletedAt) throw errors.notFound("Donor not found");
  const member = await db.donorSegmentMember.upsert({
    where: { segmentId_donorProfileId: { segmentId, donorProfileId } },
    create: { segmentId, donorProfileId, addedById: actor.userId },
    update: {},
  });
  await audit({ actorUserId: actor.userId, action: "donor.segment_member_added", entityType: "DonorSegmentMember", entityId: member.id, after: { segmentId, donorProfileId }, requestId: meta.requestId, ip: meta.ip });
  return member;
}

export async function removeDonorFromSegment(segmentId: string, donorProfileId: string, actor: { userId: string }, meta: RequestMeta) {
  const res = await db.donorSegmentMember.deleteMany({ where: { segmentId, donorProfileId } });
  await audit({ actorUserId: actor.userId, action: "donor.segment_member_removed", entityType: "DonorSegmentMember", entityId: `${segmentId}:${donorProfileId}`, after: { removed: res.count }, requestId: meta.requestId, ip: meta.ip });
  return { removed: res.count };
}

/** Donor interaction history rides the registry InteractionLog. */
export async function addInteraction(
  donorProfileId: string,
  input: { kind: string; summary: string; occurredAt?: Date },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const dp = await db.donorProfile.findUnique({ where: { id: donorProfileId } });
  if (!dp || dp.deletedAt) throw errors.notFound("Donor not found");
  if (!["note", "call", "sms", "email", "visit", "meeting"].includes(input.kind)) {
    throw errors.validation("Invalid interaction kind");
  }
  const row = await db.interactionLog.create({
    data: { personId: dp.personId, kind: input.kind, summary: input.summary, occurredAt: input.occurredAt ?? new Date(), actorId: actor.userId },
  });
  await audit({ actorUserId: actor.userId, action: "donor.interaction_logged", entityType: "InteractionLog", entityId: row.id, after: { kind: input.kind, donorProfileId }, requestId: meta.requestId, ip: meta.ip });
  return row;
}

// ---------------------------------------------------------------------------
// Donor portal (own data only)
// ---------------------------------------------------------------------------
export async function donorPortalPayload(userId: string, personId: string | null) {
  if (!personId) throw errors.business("No donor profile linked", "حساب شما به پرونده خیر متصل نیست.");
  // Lazy-create the donor persona on first portal visit — users without any
  // donation yet get an honest empty dashboard instead of an error.
  const dp = await (await import("@/modules/donations/donations.service")).ensureProfileForPerson(personId).then(() =>
    db.donorProfile.findUnique({ where: { personId } }),
  );
  if (!dp) throw errors.business("No donor profile linked", "حساب شما به پرونده خیر متصل نیست.");
  const [totals, donations, plans, receipts, prefs] = await Promise.all([
    donorTotals(dp.id),
    db.donation.findMany({
      where: { donorProfileId: dp.id },
      include: {
        campaign: { select: { id: true, titleFa: true, campaignNo: true } },
        receipt: { select: { receiptNo: true, issuedAt: true } },
        transactions: { select: { authority: true, status: true } },
      },
      orderBy: { donatedAt: "desc" },
      take: 100,
    }),
    db.recurringDonationPlan.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    }),
    db.donationReceipt.findMany({
      where: { donation: { donorProfileId: dp.id } },
      include: { donation: { select: { donationNo: true, amountToman: true, donatedAt: true, isAnonymous: true } } },
      orderBy: { issuedAt: "desc" },
    }),
    db.donorNotificationPreference.findUnique({ where: { userId } }),
  ]);
  // caseId is a logical ref — resolve case labels explicitly
  const caseIds = [...new Set(donations.map((d) => d.caseId).filter(Boolean))] as string[];
  const caseRows = caseIds.length
    ? await db.supportCase.findMany({ where: { id: { in: caseIds } }, select: { id: true, caseNo: true, title: true } })
    : [];
  const caseById = new Map(caseRows.map((c) => [c.id, c]));
  const supportedCampaigns = new Map<string, { id: string; titleFa: string; totalToman: number }>();
  const supportedCases = new Map<string, { id: string; caseNo: string; title: string; totalToman: number }>();
  for (const d of donations) {
    if (d.status !== "verified") continue;
    if (d.campaign) {
      const cur = supportedCampaigns.get(d.campaign.id) ?? { id: d.campaign.id, titleFa: d.campaign.titleFa, totalToman: 0 };
      cur.totalToman += d.amountToman;
      supportedCampaigns.set(d.campaign.id, cur);
    }
    if (d.caseId) {
      const c = caseById.get(d.caseId);
      if (c) {
        const cur = supportedCases.get(c.id) ?? { id: c.id, caseNo: c.caseNo, title: c.title, totalToman: 0 };
        cur.totalToman += d.amountToman;
        supportedCases.set(c.id, cur);
      }
    }
  }
  return {
    donor: { id: dp.id, donorCode: dp.donorCode, isAnonymousPublic: dp.isAnonymousPublic, communicationPrefs: JSON.parse(dp.communicationPrefsJson || "{}") },
    totals,
    donations: donations.map((d) => ({
      id: d.id,
      donationNo: d.donationNo,
      type: d.type,
      status: d.status,
      isMonetary: d.isMonetary,
      amountToman: d.amountToman,
      channel: d.channel,
      isAnonymous: d.isAnonymous,
      donatedAt: d.donatedAt,
      campaignTitle: d.campaign?.titleFa ?? null,
      caseTitle: d.caseId ? caseById.get(d.caseId)?.title ?? null : null,
      receiptNo: d.receipt?.receiptNo ?? null,
      latestAuthority: d.transactions[0]?.authority ?? null,
    })),
    recurringPlans: plans,
    receipts,
    supportedCampaigns: [...supportedCampaigns.values()],
    supportedCases: [...supportedCases.values()],
    notificationPrefs: prefs?.prefsJson ? JSON.parse(prefs.prefsJson) : null,
  };
}
