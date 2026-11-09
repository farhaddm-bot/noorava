/**
 * Allocation engine (Stage 3 §5, D-017).
 *
 * Allocations are the SINGLE funding truth:
 *   - SupportCase.collectedAmountToman  = Σ signed allocation rows → case
 *   - campaign collected                = Σ signed allocation rows → campaign
 * Payment transactions record money movement; allocations record where it may
 * be spent. Rows are append-only: positives allocate, negatives reverse.
 *
 * Eligibility follows the donation's restriction tag:
 *   case-restricted   → only its own case
 *   campaign-restricted → only its own campaign
 *   program-restricted  → programs ship in Stage 5 (rejected for now)
 *   unrestricted        → any active case / campaign / general pool
 *
 * Constraints: verified monetary donations only; partial allocations allowed;
 * Σ(rows) + requested ≤ donation.amount − refunded (never over-allocate).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { dispatchNotification } from "@/modules/donations/notify.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import type { Prisma } from "@prisma/client";

/** Optional transaction-scoped client (Stage 7 integrity hardening): callers
 *  that need atomic donation settlement thread their `tx` through here; the
 *  notification/milestone side effects are then deferred to post-commit. */
export type DbClient = Prisma.TransactionClient | typeof db;

export const ALLOCATION_TARGET_TYPES = ["case", "campaign", "program", "general_pool"] as const;
export type AllocationTargetType = (typeof ALLOCATION_TARGET_TYPES)[number];

/** Signed balance of a donation: Σ all rows (allocations minus reversals). */
export async function allocatedBalance(donationId: string, client: DbClient = db): Promise<number> {
  const agg = await client.donationAllocation.aggregate({
    where: { donationId },
    _sum: { amountToman: true },
  });
  return agg._sum.amountToman ?? 0;
}

export async function availableForAllocation(donationId: string): Promise<number> {
  const d = await db.donation.findUnique({ where: { id: donationId }, select: { amountToman: true, refundedToman: true, isMonetary: true, status: true } });
  if (!d) throw errors.notFound("Donation not found");
  const balance = await allocatedBalance(donationId);
  return d.amountToman - d.refundedToman - balance;
}

async function setting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.systemSetting.findUnique({ where: { key } });
  if (!row) return fallback;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Recompute + milestone hooks
// ---------------------------------------------------------------------------
export async function recomputeCaseCollected(caseId: string, client: DbClient = db): Promise<number> {
  const agg = await client.donationAllocation.aggregate({
    where: { targetType: "case", caseId },
    _sum: { amountToman: true },
  });
  const collected = Math.max(0, agg._sum.amountToman ?? 0);
  const prev = await client.supportCase.findUnique({ where: { id: caseId }, select: { collectedAmountToman: true, approvedAmountToman: true, estimatedCostToman: true, title: true, caseNo: true } });
  if (!prev) return 0;
  if (prev.collectedAmountToman !== collected) {
    await client.supportCase.update({ where: { id: caseId }, data: { collectedAmountToman: collected } });
  }
  // Funding milestone: crossing the approved (or estimated) target upward.
  // Notification fan-out stays on the global client — inside a transaction it
  // would run after commit via the caller (SQLite single-writer discipline).
  if (client === db) {
    const target = prev.approvedAmountToman ?? prev.estimatedCostToman ?? 0;
    if (target > 0 && prev.collectedAmountToman < target && collected >= target) {
      const assignments = await db.caseAssignment.findMany({
        where: { caseId, unassignedAt: null },
        select: { socialWorkerId: true },
      });
      for (const a of assignments) {
        await dispatchNotification({
          kind: "case_funding_milestone",
          userId: a.socialWorkerId,
          titleFa: "تأمین مالی پرونده کامل شد",
          bodyFa: `پرونده «${prev.title}» (${prev.caseNo}) به هدف مالی خود رسید.`,
          link: `/office/cases/${caseId}`,
          relatedType: "SupportCase",
          relatedId: caseId,
        });
      }
    }
  }
  return collected;
}

/** Program funding mirror of recomputeCaseCollected (Stage 7 — program
 *  allocations activated; Stage 3's "arrive with Stage 5" placeholder gone). */
export async function recomputeProgramCollected(programId: string, client: DbClient = db): Promise<number> {
  const agg = await client.donationAllocation.aggregate({
    where: { targetType: "program", programId },
    _sum: { amountToman: true },
  });
  const collected = Math.max(0, agg._sum.amountToman ?? 0);
  const prog = await client.empowermentProgram.findUnique({ where: { id: programId }, select: { collectedAmountToman: true } });
  if (prog && prog.collectedAmountToman !== collected) {
    await client.empowermentProgram.update({ where: { id: programId }, data: { collectedAmountToman: collected } });
  }
  return collected;
}

export async function campaignCollected(campaignId: string): Promise<number> {
  const agg = await db.donationAllocation.aggregate({
    where: { targetType: "campaign", campaignId },
    _sum: { amountToman: true },
  });
  return Math.max(0, agg._sum.amountToman ?? 0);
}

/** Milestone notifications when the campaign crosses configured percentages. */
export async function checkCampaignMilestones(campaignId: string): Promise<void> {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true, campaignNo: true, titleFa: true, goalAmountToman: true, status: true, ownerUserId: true },
  });
  if (!campaign || campaign.status === "draft" || campaign.status === "archived") return;
  const collected = await campaignCollected(campaignId);
  const percent = campaign.goalAmountToman > 0 ? Math.floor((collected / campaign.goalAmountToman) * 100) : 0;
  const milestones = await setting<number[]>("campaigns.milestone_percents", [50, 80, 100]);
  for (const m of milestones) {
    if (percent >= m) {
      const key = `campaigns.milestone_${m}_sent_${campaignId}`;
      const already = await db.systemSetting.findUnique({ where: { key } });
      if (already) continue;
      await db.systemSetting.create({
        data: { key, valueJson: "true", valueType: "boolean", description: "milestone de-duplication flag" },
      });
      await dispatchNotification({
        kind: m >= 100 ? "campaign_completed" : "campaign_progress",
        userId: campaign.ownerUserId,
        titleFa: m >= 100 ? "کمپین به هدف رسید" : `کمپین از ${m}٪ هدف گذشت`,
        bodyFa: `کمپین «${campaign.titleFa}» — جمع‌آوری فعلی ${collected.toLocaleString("en-US")} تومان از هدف ${campaign.goalAmountToman.toLocaleString("en-US")} تومان.`,
        link: `/office/campaigns/${campaignId}`,
        relatedType: "Campaign",
        relatedId: campaignId,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Auto-allocation of restricted gifts (called by payment verification)
// Returns the affected target so transactional callers can run the post-commit
// side effects (milestones) after the settlement transaction commits.
// ---------------------------------------------------------------------------
export interface AutoAllocationResult {
  targetType: "case" | "campaign" | "program";
  caseId?: string;
  campaignId?: string;
  programId?: string;
  amountToman: number;
}

export async function autoAllocateRestricted(donationId: string, meta: RequestMeta, client?: DbClient): Promise<AutoAllocationResult | null> {
  const dbc = client ?? db;
  const d = await dbc.donation.findUnique({ where: { id: donationId } });
  if (!d || !d.isMonetary || d.status !== "verified") return null;
  const balance = await allocatedBalance(donationId, dbc);
  const allocatable = d.amountToman - d.refundedToman - balance;
  if (allocatable <= 0) return null;
  if (d.restriction === "case" && d.caseId) {
    await dbc.donationAllocation.create({
      data: { donationId, kind: "allocation", targetType: "case", caseId: d.caseId, amountToman: allocatable, note: "تخصیص خودکار کمکِ مقیدشده به پرونده" },
    });
    await audit({ action: "allocation.created", entityType: "DonationAllocation", entityId: donationId, after: { targetType: "case", caseId: d.caseId, amountToman: allocatable, auto: true }, requestId: meta.requestId, ip: meta.ip }, dbc);
    await recomputeCaseCollected(d.caseId, dbc);
    return { targetType: "case", caseId: d.caseId, amountToman: allocatable };
  } else if (d.restriction === "campaign" && d.campaignId) {
    await dbc.donationAllocation.create({
      data: { donationId, kind: "allocation", targetType: "campaign", campaignId: d.campaignId, amountToman: allocatable, note: "تخصیص خودکار کمکِ مقیدشده به کمپین" },
    });
    await audit({ action: "allocation.created", entityType: "DonationAllocation", entityId: donationId, after: { targetType: "campaign", campaignId: d.campaignId, amountToman: allocatable, auto: true }, requestId: meta.requestId, ip: meta.ip }, dbc);
    if (!client) await checkCampaignMilestones(d.campaignId); // post-commit when transactional
    return { targetType: "campaign", campaignId: d.campaignId, amountToman: allocatable };
  } else if (d.restriction === "program" && d.programId) {
    await dbc.donationAllocation.create({
      data: { donationId, kind: "allocation", targetType: "program", programId: d.programId, amountToman: allocatable, note: "تخصیص خودکار کمکِ مقیدشده به برنامه" },
    });
    await audit({ action: "allocation.created", entityType: "DonationAllocation", entityId: donationId, after: { targetType: "program", programId: d.programId, amountToman: allocatable, auto: true }, requestId: meta.requestId, ip: meta.ip }, dbc);
    await recomputeProgramCollected(d.programId, dbc);
    return { targetType: "program", programId: d.programId, amountToman: allocatable };
  }
  // unrestricted: no automatic row — office allocates deliberately.
  return null;
}

// ---------------------------------------------------------------------------
// Manual allocation console
// ---------------------------------------------------------------------------
export interface AllocateInput {
  donationId: string;
  targetType: AllocationTargetType;
  amountToman: number;
  caseId?: string;
  campaignId?: string;
  programId?: string;
  note?: string;
}

export async function allocateDonation(input: AllocateInput, actor: { userId: string }, meta: RequestMeta) {
  const d = await db.donation.findUnique({ where: { id: input.donationId } });
  if (!d || d.deletedAt) throw errors.notFound("Donation not found");
  if (d.status !== "verified") {
    throw errors.business("Only verified donations can be allocated", "فقط کمک‌های تأییدشده قابل تخصیص هستند.");
  }
  if (!d.isMonetary) {
    throw errors.business("In-kind donations are not allocated", "کمک‌های غیرنقدی تخصیص مالی ندارند.");
  }
  if (!Number.isInteger(input.amountToman) || input.amountToman <= 0) {
    throw errors.validation("amountToman must be a positive integer");
  }
  const available = await availableForAllocation(input.donationId);
  if (input.amountToman > available) {
    throw errors.business(
      `Allocation ${input.amountToman} exceeds available eligible balance ${available}`,
      "مبلغ تخصیص از مانده قابل تخصیص این کمک بیشتر است.",
    );
  }

  // Restriction-driven eligibility
  if (d.restriction === "case") {
    if (input.targetType !== "case" || input.caseId !== d.caseId) {
      throw errors.business("This donation is restricted to its own case", "این کمک به پروندهٔ مشخصی مقیدشده است و فقط به همان پرونده تخصیص می‌یابد.");
    }
  } else if (d.restriction === "campaign") {
    if (input.targetType !== "campaign" || input.campaignId !== d.campaignId) {
      throw errors.business("This donation is restricted to its own campaign", "این کمک به کمپینِ مشخصی مقیدشده است و فقط به همان کمپین تخصیص می‌یابد.");
    }
  } else if (d.restriction === "program") {
    if (input.targetType !== "program" || input.programId !== d.programId) {
      throw errors.business("This donation is restricted to its own program", "این کمک به برنامهٔ مشخصی مقیدشده است و فقط به همان برنامه تخصیص می‌یابد.");
    }
  }

  if (input.targetType === "case") {
    if (!input.caseId) throw errors.validation("caseId required for case allocations");
    const c = await db.supportCase.findUnique({ where: { id: input.caseId }, select: { id: true, status: true } });
    if (!c) throw errors.notFound("Case not found");
    if (["closed", "rejected"].includes(c.status)) {
      throw errors.business("Case is closed", "پرونده بسته‌شده مقصد تخصیص نیست.");
    }
  } else if (input.targetType === "campaign") {
    if (!input.campaignId) throw errors.validation("campaignId required for campaign allocations");
    const c = await db.campaign.findUnique({ where: { id: input.campaignId }, select: { id: true, status: true } });
    if (!c) throw errors.notFound("Campaign not found");
    if (!["scheduled", "active", "paused"].includes(c.status)) {
      throw errors.business("Campaign is not accepting allocations", "کمپین فعال برای تخصیص نیست.");
    }
  } else if (input.targetType === "program") {
    if (!input.programId) throw errors.validation("programId required for program allocations");
    const p = await db.empowermentProgram.findUnique({ where: { id: input.programId }, select: { id: true, status: true, titleFa: true } });
    if (!p || p.status === "archived") throw errors.notFound("Program not found");
    if (!["active", "paused", "completed"].includes(p.status)) {
      throw errors.business("Program is not accepting allocations", "برنامه فعال برای تخصیص نیست.");
    }
  }

  const row = await db.donationAllocation.create({
    data: {
      donationId: input.donationId,
      kind: "allocation",
      targetType: input.targetType,
      caseId: input.targetType === "case" ? input.caseId : null,
      campaignId: input.targetType === "campaign" ? input.campaignId : null,
      programId: input.targetType === "program" ? input.programId : null,
      amountToman: input.amountToman,
      note: input.note,
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "allocation.created",
    entityType: "DonationAllocation",
    entityId: row.id,
    after: { donationId: input.donationId, targetType: input.targetType, amountToman: input.amountToman, caseId: input.caseId, campaignId: input.campaignId, programId: input.programId },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  if (input.targetType === "case" && input.caseId) await recomputeCaseCollected(input.caseId);
  if (input.targetType === "campaign" && input.campaignId) await checkCampaignMilestones(input.campaignId);
  if (input.targetType === "program" && input.programId) await recomputeProgramCollected(input.programId);
  return row;
}

/** Reverse (fully or partially) an active allocation row — append-only. */
export async function reverseAllocation(allocationId: string, amountToman: number | undefined, reason: string, actor: { userId: string }, meta: RequestMeta) {
  const original = await db.donationAllocation.findUnique({ where: { id: allocationId } });
  if (!original) throw errors.notFound("Allocation not found");
  if (original.kind !== "allocation") throw errors.validation("Only allocation rows can be reversed");
  const amount = amountToman ?? original.amountToman;
  if (!Number.isInteger(amount) || amount <= 0 || amount > original.amountToman) {
    throw errors.validation("Reversal amount must be positive and ≤ original allocation");
  }
  const row = await db.donationAllocation.create({
    data: {
      donationId: original.donationId,
      kind: "reversal",
      targetType: original.targetType,
      caseId: original.caseId,
      campaignId: original.campaignId,
      programId: original.programId,
      amountToman: -amount,
      note: reason,
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "allocation.reversed",
    entityType: "DonationAllocation",
    entityId: row.id,
    before: { originalId: original.id, amountToman: original.amountToman },
    after: { reversalId: row.id, amountToman: -amount, reason },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  if (original.targetType === "case" && original.caseId) await recomputeCaseCollected(original.caseId);
  if (original.targetType === "campaign" && original.campaignId) await checkCampaignMilestones(original.campaignId);
  return row;
}

export async function listAllocations(opts: { donationId?: string; targetType?: string; page: number; pageSize: number }) {
  const where = {
    ...(opts.donationId ? { donationId: opts.donationId } : {}),
    ...(opts.targetType ? { targetType: opts.targetType } : {}),
  };
  const [total, rows] = await Promise.all([
    db.donationAllocation.count({ where }),
    db.donationAllocation.findMany({
      where,
      include: { donation: { select: { donationNo: true, restriction: true, status: true } } },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return { total, rows };
}

/** Allocation history of one donation (full append-only trail). */
export async function allocationHistory(donationId: string) {
  return db.donationAllocation.findMany({
    where: { donationId },
    orderBy: { createdAt: "asc" },
    include: { donation: { select: { donationNo: true } } },
  });
}
