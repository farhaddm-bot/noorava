/**
 * Campaign management (Stage 3 §3, D-019).
 *
 * Lifecycle with approval-before-publication:
 *   draft → pending_approval → (approve) scheduled|active → paused/… → completed
 *   rejected returns to draft; terminal statuses can be archived.
 * SoD: the campaign owner can never approve/publish their own campaign.
 *
 * Collected amounts come from the allocation ledger (D-017) — never from
 * frontend counters. Lazy sweeps move scheduled→active and active→completed
 * on read; goal completion is detected by the allocation milestone hook.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextCampaignNo } from "@/modules/codes";
import { campaignCollected } from "@/modules/donations/allocations.service";

export const CAMPAIGN_STATUSES = [
  "draft", "pending_approval", "scheduled", "active", "paused", "completed", "cancelled", "archived",
] as const;

export const CAMPAIGN_WORKFLOW: Record<string, string[]> = {
  draft: ["pending_approval"],
  pending_approval: ["draft", "scheduled", "active"], // reject | approve
  scheduled: ["active", "paused", "cancelled"],
  active: ["paused", "completed", "cancelled"],
  paused: ["active", "cancelled"],
  completed: ["archived"],
  cancelled: ["archived"],
  archived: [],
};

export const CAMPAIGN_STATUS_FA: Record<string, string> = {
  draft: "پیش‌نویس",
  pending_approval: "در انتظار تأیید",
  scheduled: "زمان‌بندی‌شده",
  active: "فعال",
  paused: "موقتاً متوقف",
  completed: "پایان‌یافته",
  cancelled: "لغوشده",
  archived: "بایگانی",
};

export interface CampaignInput {
  titleFa: string;
  descriptionFa: string;
  goalAmountToman: number;
  startAt: Date;
  endAt: Date;
  visibility?: "public" | "private" | "sponsors_only";
  targetAudience?: string;
  donationOptionsToman?: number[];
  termsFa?: string;
  coverImagePath?: string;
  caseIds?: string[];
}

function validateDates(startAt: Date, endAt: Date) {
  if (endAt <= startAt) throw errors.validationFa("endAt must be after startAt", "تاریخ پایان باید پس از شروع باشد.");
  if (startAt.getTime() < Date.now() - 365 * 86_400_000) {
    throw errors.validationFa("startAt is implausibly old", "تاریخ شروع نامعتبر است.");
  }
}

export async function createCampaign(input: CampaignInput, actor: { userId: string }, meta: RequestMeta) {
  if (!Number.isInteger(input.goalAmountToman) || input.goalAmountToman < 1_000_000) {
    throw errors.validationFa("Goal must be ≥ 1,000,000 Toman", "هدف مالی کمپین حداقل ۱٬۰۰۰٬۰۰۰ تومان است.");
  }
  validateDates(input.startAt, input.endAt);
  const campaign = await db.campaign.create({
    data: {
      campaignNo: await nextCampaignNo(),
      titleFa: input.titleFa,
      descriptionFa: input.descriptionFa,
      coverImagePath: input.coverImagePath ?? null,
      goalAmountToman: input.goalAmountToman,
      startAt: input.startAt,
      endAt: input.endAt,
      visibility: input.visibility ?? "public",
      targetAudience: input.targetAudience ?? null,
      donationOptionsJson: input.donationOptionsToman?.length ? JSON.stringify(input.donationOptionsToman.slice(0, 6)) : null,
      termsFa: input.termsFa ?? null,
      ownerUserId: actor.userId,
      createdById: actor.userId,
      cases: input.caseIds?.length
        ? { create: input.caseIds.slice(0, 20).map((caseId) => ({ caseId, addedById: actor.userId })) }
        : undefined,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "campaign.created",
    entityType: "Campaign",
    entityId: campaign.id,
    after: { campaignNo: campaign.campaignNo, titleFa: campaign.titleFa, goalAmountToman: campaign.goalAmountToman },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return campaign;
}

export async function updateCampaign(id: string, input: Partial<CampaignInput>, actor: { userId: string }, meta: RequestMeta) {
  const existing = await db.campaign.findUnique({ where: { id }, include: { cases: true } });
  if (!existing || existing.deletedAt) throw errors.notFound("Campaign not found");
  if (!["draft", "pending_approval", "scheduled"].includes(existing.status)) {
    throw errors.business("Only draft/pending/scheduled campaigns can be edited", "فقط کمپین‌های پیش‌نویس یا در انتظار قابل ویرایش هستند.");
  }
  if (input.startAt || input.endAt) {
    validateDates(input.startAt ?? existing.startAt, input.endAt ?? existing.endAt);
  }
  const data: Record<string, unknown> = { version: { increment: 1 } };
  for (const key of ["titleFa", "descriptionFa", "visibility", "targetAudience", "termsFa", "coverImagePath"] as const) {
    if (input[key] !== undefined) data[key] = input[key];
  }
  if (input.goalAmountToman !== undefined) {
    if (!Number.isInteger(input.goalAmountToman) || input.goalAmountToman < 1_000_000) {
      throw errors.validation("Goal must be ≥ 1,000,000 Toman");
    }
    data.goalAmountToman = input.goalAmountToman;
  }
  if (input.startAt) data.startAt = input.startAt;
  if (input.endAt) data.endAt = input.endAt;
  if (input.donationOptionsToman !== undefined) {
    data.donationOptionsJson = input.donationOptionsToman?.length ? JSON.stringify(input.donationOptionsToman.slice(0, 6)) : null;
  }
  const campaign = await db.campaign.update({ where: { id }, data });
  if (input.caseIds) {
    const wanted = new Set(input.caseIds.slice(0, 20));
    const current = new Set(existing.cases.map((c) => c.caseId));
    for (const caseId of wanted) {
      if (!current.has(caseId)) await db.campaignCase.create({ data: { campaignId: id, caseId, addedById: actor.userId } }).catch(() => undefined);
    }
    for (const caseId of current) {
      if (!wanted.has(caseId)) await db.campaignCase.deleteMany({ where: { campaignId: id, caseId } });
    }
  }
  await audit({
    actorUserId: actor.userId,
    action: "campaign.updated",
    entityType: "Campaign",
    entityId: id,
    before: { status: existing.status, goalAmountToman: existing.goalAmountToman },
    after: { status: existing.status, goalAmountToman: (data.goalAmountToman as number) ?? existing.goalAmountToman },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return campaign;
}

async function loadCampaign(id: string) {
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c || c.deletedAt) throw errors.notFound("Campaign not found");
  return c;
}

/** Owner submits for approval. */
export async function submitCampaign(id: string, actor: { userId: string }, meta: RequestMeta) {
  const c = await loadCampaign(id);
  if (c.status !== "draft") throw errors.business("Only draft campaigns can be submitted", "فقط پیش‌نویس‌ها قابل ارسال برای تأیید هستند.");
  const updated = await db.campaign.update({ where: { id }, data: { status: "pending_approval", submittedAt: new Date() } });
  await audit({ actorUserId: actor.userId, action: "campaign.submitted", entityType: "Campaign", entityId: id, after: { status: "pending_approval" }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

/** Approver publishes (SoD: not the owner). */
export async function decideCampaign(id: string, decision: "approve" | "reject", actor: { userId: string }, note?: string, meta?: RequestMeta) {
  const c = await loadCampaign(id);
  if (c.status !== "pending_approval") throw errors.business("Campaign is not awaiting approval", "این کمپین در انتظار تأیید نیست.");
  if (c.ownerUserId === actor.userId) {
    throw errors.business("Separation of duties: owner cannot approve own campaign", "تفکیک وظایف: مالک کمپین نمی‌تواند کمپین خودش را تأیید/منتشر کند.");
  }
  if (decision === "reject") {
    const updated = await db.campaign.update({
      where: { id },
      data: { status: "draft", approvalNote: note ?? "ردشده", approvedByUserId: actor.userId, approvedAt: new Date() },
    });
    await audit({ actorUserId: actor.userId, action: "campaign.rejected", entityType: "Campaign", entityId: id, after: { status: "draft", note }, requestId: meta?.requestId, ip: meta?.ip });
    return updated;
  }
  const now = new Date();
  const status = c.startAt > now ? "scheduled" : "active";
  const updated = await db.campaign.update({
    where: { id },
    data: {
      status,
      approvedByUserId: actor.userId,
      approvedAt: now,
      approvalNote: note ?? null,
      publishedAt: status === "active" ? now : null,
    },
  });
  await audit({ actorUserId: actor.userId, action: "campaign.approved", entityType: "Campaign", entityId: id, after: { status }, requestId: meta?.requestId, ip: meta?.ip });
  return updated;
}

export async function transitionCampaign(id: string, target: string, actor: { userId: string }, meta: RequestMeta) {
  const c = await loadCampaign(id);
  const allowed = CAMPAIGN_WORKFLOW[c.status] ?? [];
  if (!allowed.includes(target)) {
    throw errors.business(`Transition ${c.status} → ${target} is not allowed`, "این گذار وضعیت برای کمپین مجاز نیست.");
  }
  const needsClosePerm = ["completed", "cancelled", "archived"].includes(target);
  if (needsClosePerm && c.ownerUserId === actor.userId) {
    // closing own campaign is allowed only via campaign.close permission (checked at route)
  }
  const data: Record<string, unknown> = { status: target };
  if (target === "active" && !c.publishedAt) data.publishedAt = new Date();
  if (target === "completed") data.completedAt = new Date();
  const updated = await db.campaign.update({ where: { id }, data });
  await audit({
    actorUserId: actor.userId,
    action: "campaign.status_changed",
    entityType: "Campaign",
    entityId: id,
    before: { status: c.status },
    after: { status: target },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return updated;
}

/** Lazy lifecycle sweep — called from list/read endpoints. */
export async function sweepCampaignStatuses(): Promise<number> {
  const now = new Date();
  const due = await db.campaign.findMany({
    where: { deletedAt: null, status: { in: ["scheduled", "active"] } },
    select: { id: true, status: true, startAt: true, endAt: true, goalAmountToman: true },
    take: 500,
  });
  let changed = 0;
  for (const c of due) {
    if (c.status === "scheduled" && c.startAt <= now) {
      await db.campaign.update({ where: { id: c.id }, data: { status: "active", publishedAt: c.startAt } });
      changed++;
    } else if (c.status === "active" && c.endAt <= now) {
      await db.campaign.update({ where: { id: c.id }, data: { status: "completed", completedAt: now } });
      changed++;
    } else if (c.status === "active") {
      const collected = await campaignCollected(c.id);
      if (c.goalAmountToman > 0 && collected >= c.goalAmountToman) {
        await db.campaign.update({ where: { id: c.id }, data: { status: "completed", completedAt: now } });
        changed++;
      }
    }
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
async function ownerNamesFa(userIds: string[]): Promise<Record<string, string>> {
  const users = await db.user.findMany({ where: { id: { in: [...new Set(userIds)] } }, select: { id: true, displayNameFa: true } });
  return Object.fromEntries(users.map((u) => [u.id, u.displayNameFa]));
}

export async function listCampaigns(opts: { status?: string; q?: string; page: number; pageSize: number }) {
  await sweepCampaignStatuses();
  const where = {
    deletedAt: null,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q ? { OR: [{ titleFa: { contains: opts.q } }, { campaignNo: { contains: opts.q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.campaign.count({ where }),
    db.campaign.findMany({
      where,
      include: { _count: { select: { cases: true, donations: true } } },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  const names = await ownerNamesFa(rows.map((c) => c.ownerUserId));
  const withProgress = await Promise.all(
    rows.map(async (c) => {
      const collected = await campaignCollected(c.id);
      return {
        id: c.id,
        campaignNo: c.campaignNo,
        titleFa: c.titleFa,
        coverImagePath: c.coverImagePath,
        goalAmountToman: c.goalAmountToman,
        collectedToman: collected,
        remainingToman: Math.max(0, c.goalAmountToman - collected),
        percent: c.goalAmountToman > 0 ? Math.min(100, Math.floor((collected / c.goalAmountToman) * 100)) : 0,
        status: c.status,
        statusFa: CAMPAIGN_STATUS_FA[c.status] ?? c.status,
        visibility: c.visibility,
        startAt: c.startAt,
        endAt: c.endAt,
        ownerNameFa: names[c.ownerUserId] ?? "—",
        caseCount: c._count.cases,
        donationCount: c._count.donations,
      };
    }),
  );
  return { total, rows: withProgress };
}

export async function getCampaignDetail(id: string) {
  const c = await db.campaign.findUnique({
    where: { id },
    include: {
      cases: true,
    },
  });
  if (!c || c.deletedAt) throw errors.notFound("Campaign not found");
  const [owner, approver, caseRows] = await Promise.all([
    db.user.findUnique({ where: { id: c.ownerUserId }, select: { displayNameFa: true } }),
    c.approvedByUserId ? db.user.findUnique({ where: { id: c.approvedByUserId }, select: { displayNameFa: true } }) : null,
    c.cases.length
      ? db.supportCase.findMany({
          where: { id: { in: c.cases.map((cc) => cc.caseId) } },
          select: { id: true, caseNo: true, title: true, status: true, approvedAmountToman: true, collectedAmountToman: true },
        })
      : Promise.resolve([]),
  ]);
  const collected = await campaignCollected(id);
  return {
    ...c,
    ownerNameFa: owner?.displayNameFa ?? "—",
    approvedByNameFa: approver?.displayNameFa ?? null,
    linkedCases: caseRows,
    statusFa: CAMPAIGN_STATUS_FA[c.status] ?? c.status,
    collectedToman: collected,
    remainingToman: Math.max(0, c.goalAmountToman - collected),
    percent: c.goalAmountToman > 0 ? Math.min(100, Math.floor((collected / c.goalAmountToman) * 100)) : 0,
    allowedTransitions: CAMPAIGN_WORKFLOW[c.status] ?? [],
  };
}

/** Public campaign list (donate page / future site absorption). */
export async function listPublicCampaigns() {
  await sweepCampaignStatuses();
  const campaigns = await db.campaign.findMany({
    where: { deletedAt: null, status: "active", visibility: "public" },
    orderBy: { startAt: "desc" },
    take: 50,
  });
  return Promise.all(
    campaigns.map(async (c) => {
      const collected = await campaignCollected(c.id);
      const daysLeft = Math.max(0, Math.ceil((c.endAt.getTime() - Date.now()) / 86_400_000));
      const donationCount = await db.donation.count({ where: { campaignId: c.id, status: "verified" } });
      return {
        id: c.id,
        campaignNo: c.campaignNo,
        titleFa: c.titleFa,
        descriptionFa: c.descriptionFa,
        coverImagePath: c.coverImagePath,
        goalAmountToman: c.goalAmountToman,
        collectedToman: collected,
        remainingToman: Math.max(0, c.goalAmountToman - collected),
        percent: c.goalAmountToman > 0 ? Math.min(100, Math.floor((collected / c.goalAmountToman) * 100)) : 0,
        donationOptionsToman: c.donationOptionsJson ? (JSON.parse(c.donationOptionsJson) as number[]) : [],
        termsFa: c.termsFa,
        daysLeft,
        donationCount,
      };
    }),
  );
}

/** Supporters list for a campaign — anonymous gifts are never attributed. */
export async function campaignSupporters(campaignId: string, take = 12) {
  const donations = await db.donation.findMany({
    where: { campaignId, status: "verified" },
    include: { donorProfile: { include: { person: { select: { firstName: true, lastName: true } } } }, sponsor: { select: { nameFa: true } } },
    orderBy: { donatedAt: "desc" },
    take,
  });
  return donations.map((d) => ({
    label: d.isAnonymous
      ? "خیر ناشناس"
      : d.sponsor?.nameFa ??
        (d.donorProfile ? `${d.donorProfile.person.firstName} ${d.donorProfile.person.lastName}` : d.donorNameSnapshot || "خیر"),
    amountToman: d.amountToman,
    donatedAt: d.donatedAt,
  }));
}
