/**
 * Recurring donation plans (Stage 3 §6).
 *
 * A plan is a provider-side mandate: we store ONLY the opaque provider token
 * reference (`providerRef`) — never card credentials (owner STAGE 3 §6, D-018).
 * Charges run when `runDueCharges` is invoked (office trigger here; a system
 * cron takes the same entry point at the hardening stage). Each charge mints a
 * donation + transaction and passes through the SAME signed verification path
 * as one-off payments — no shortcuts.
 *
 * Failure handling: retry after `recurring.retry_days`; after
 * `recurring.max_failures` consecutive failures the plan pauses itself and the
 * donor is notified.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextPlanNo } from "@/modules/codes";
import { SANDBOX_GATEWAY, TRANSACTION_TTL_MS, newAuthority, newMandateRef, newReferenceNo, signCallback } from "@/modules/donations/gateway";
import { autoAllocateRestricted, checkCampaignMilestones, recomputeCaseCollected } from "@/modules/donations/allocations.service";
import { issueReceipt } from "@/modules/donations/donations.service";
import { dispatchNotification } from "@/modules/donations/notify.service";

export const FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

async function setting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.systemSetting.findUnique({ where: { key } });
  if (!row) return fallback;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return fallback;
  }
}

/** Next charge datetime strictly after `from` for a frequency. */
export function nextChargeDate(frequency: Frequency, from: Date, dayOfMonth?: number | null, dayOfWeek?: number | null): Date {
  const d = new Date(from.getTime());
  if (frequency === "daily") {
    d.setUTCDate(d.getUTCDate() + 1);
    return d;
  }
  if (frequency === "weekly") {
    const target = Math.min(6, Math.max(0, dayOfWeek ?? d.getUTCDay()));
    let add = (target - d.getUTCDay() + 7) % 7;
    if (add === 0) add = 7;
    d.setUTCDate(d.getUTCDate() + add);
    return d;
  }
  // monthly — anchor on the configured day; clamp to month length
  const dom = Math.min(31, Math.max(1, dayOfMonth ?? d.getUTCDate()));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  for (let i = 0; i <= 240; i++) {
    const ny = y + Math.floor((m + i) / 12);
    const nm = (m + i) % 12;
    const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    const day = Math.min(dom, lastDay);
    const candidate = new Date(Date.UTC(ny, nm, day, 9, 0, 0)); // ~12:30 Tehran
    if (candidate.getTime() > from.getTime()) return candidate;
  }
  return d;
}

export interface CreatePlanInput {
  amountToman: number;
  frequency: Frequency;
  dayOfMonth?: number;
  dayOfWeek?: number;
  startOn?: Date;
  endOn?: Date;
  restriction?: "unrestricted" | "case" | "campaign";
  caseId?: string;
  campaignId?: string;
}

export async function createPlan(input: CreatePlanInput, identity: { userId: string; personId: string | null }, meta: RequestMeta) {
  if (!Number.isInteger(input.amountToman) || input.amountToman < 100_000) {
    throw errors.validationFa("Minimum recurring amount is 100,000 Toman", "حداقل مبلغ کمک مستمر ۱۰۰٬۰۰۰ تومان است.");
  }
  if (!identity.personId) throw errors.business("Portal account has no linked person", "حساب شما به پرونده حامی متصل نیست.");
  const { ensureProfileForPerson } = await import("@/modules/donations/donations.service");
  const donorProfileId = await ensureProfileForPerson(identity.personId);

  let restriction = "unrestricted";
  if (input.restriction === "case") {
    if (!input.caseId) throw errors.validation("caseId required");
    const c = await db.supportCase.findUnique({ where: { id: input.caseId }, select: { status: true } });
    if (!c || ["closed", "rejected", "suspended"].includes(c.status)) {
      throw errors.business("Case is not accepting support", "این پرونده پذیرش حمایت ندارد.");
    }
    restriction = "case";
  } else if (input.restriction === "campaign") {
    if (!input.campaignId) throw errors.validation("campaignId required");
    const c = await db.campaign.findUnique({ where: { id: input.campaignId }, select: { status: true } });
    if (!c || c.status !== "active") throw errors.business("Campaign is not active", "این کمپین فعال نیست.");
    restriction = "campaign";
  }

  const startOn = input.startOn ?? nextChargeDate(input.frequency, new Date(), input.dayOfMonth, input.dayOfWeek);
  const plan = await db.recurringDonationPlan.create({
    data: {
      planNo: await nextPlanNo(),
      donorProfileId,
      userId: identity.userId,
      amountToman: input.amountToman,
      frequency: input.frequency,
      dayOfMonth: input.frequency === "monthly" ? input.dayOfMonth ?? startOn.getUTCDate() : null,
      dayOfWeek: input.frequency === "weekly" ? input.dayOfWeek ?? startOn.getUTCDay() : null,
      restriction,
      caseId: input.caseId ?? null,
      campaignId: input.campaignId ?? null,
      status: "active",
      startOn,
      endOn: input.endOn ?? null,
      nextChargeAt: startOn,
      providerRef: newMandateRef(), // opaque provider mandate — no card data, ever
    },
  });
  await audit({
    actorUserId: identity.userId,
    action: "recurring.plan_created",
    entityType: "RecurringDonationPlan",
    entityId: plan.id,
    after: { planNo: plan.planNo, amountToman: plan.amountToman, frequency: plan.frequency, restriction },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return plan;
}

function assertOwnPlan(plan: { userId: string }, actor: { userId: string }) {
  if (plan.userId !== actor.userId) throw errors.notFound("Plan not found");
}

export async function listOwnPlans(userId: string) {
  const plans = await db.recurringDonationPlan.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { donations: { orderBy: { donatedAt: "desc" }, take: 5, select: { donationNo: true, amountToman: true, status: true, donatedAt: true } } },
  });
  // Resolve restriction target labels (caseId/campaignId are logical refs)
  const [campRows, caseRows] = await Promise.all([
    db.campaign.findMany({ where: { id: { in: plans.map((p) => p.campaignId).filter(Boolean) as string[] } }, select: { id: true, titleFa: true } }),
    db.supportCase.findMany({ where: { id: { in: plans.map((p) => p.caseId).filter(Boolean) as string[] } }, select: { id: true, caseNo: true, title: true } }),
  ]);
  const campById = new Map(campRows.map((c) => [c.id, c.titleFa]));
  const caseById = new Map(caseRows.map((c) => [c.id, c.title]));
  return plans.map((p) => ({
    id: p.id,
    planNo: p.planNo,
    amountToman: p.amountToman,
    frequency: p.frequency,
    dayOfMonth: p.dayOfMonth,
    dayOfWeek: p.dayOfWeek,
    status: p.status,
    restriction: p.restriction,
    targetLabel: p.restriction === "campaign" ? campById.get(p.campaignId ?? "") ?? null : p.restriction === "case" ? caseById.get(p.caseId ?? "") ?? null : null,
    startOn: p.startOn,
    endOn: p.endOn,
    nextChargeAt: p.nextChargeAt,
    lastChargeAt: p.lastChargeAt,
    failureCount: p.failureCount,
    recentCharges: p.donations,
  }));
}

export async function updateOwnPlan(planId: string, actor: { userId: string }, patch: { amountToman?: number; endOn?: Date | null }, meta: RequestMeta) {
  const plan = await db.recurringDonationPlan.findUnique({ where: { id: planId } });
  if (!plan) throw errors.notFound("Plan not found");
  assertOwnPlan(plan, actor);
  if (["cancelled", "completed"].includes(plan.status)) throw errors.business("Plan is finished", "این طرح پایان یافته است.");
  const data: Record<string, unknown> = {};
  if (patch.amountToman !== undefined) {
    if (!Number.isInteger(patch.amountToman) || patch.amountToman < 100_000) {
      throw errors.validation("Minimum recurring amount is 100,000 Toman");
    }
    data.amountToman = patch.amountToman;
  }
  if (patch.endOn !== undefined) data.endOn = patch.endOn;
  const updated = await db.recurringDonationPlan.update({ where: { id: planId }, data });
  await audit({ actorUserId: actor.userId, action: "recurring.plan_updated", entityType: "RecurringDonationPlan", entityId: planId, after: data, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function transitionOwnPlan(planId: string, action: "pause" | "resume" | "cancel", actor: { userId: string }, reason?: string, meta?: RequestMeta) {
  const plan = await db.recurringDonationPlan.findUnique({ where: { id: planId } });
  if (!plan) throw errors.notFound("Plan not found");
  assertOwnPlan(plan, actor);
  const data: Record<string, unknown> = {};
  if (action === "pause") {
    if (plan.status !== "active") throw errors.business("Only active plans can pause", "فقط طرح فعال قابل توقف است.");
    data.status = "paused";
  } else if (action === "resume") {
    if (plan.status !== "paused") throw errors.business("Only paused plans can resume", "فقط طرح متوقف‌شده قابل ادامه است.");
    data.status = "active";
    data.failureCount = 0;
    data.nextChargeAt = nextChargeDate(plan.frequency as Frequency, new Date(), plan.dayOfMonth, plan.dayOfWeek);
  } else {
    if (["cancelled", "completed"].includes(plan.status)) throw errors.business("Plan already finished", "طرح پایان یافته است.");
    data.status = "cancelled";
    data.cancelReason = reason ?? "لغو توسط خیر";
    data.cancelledAt = new Date();
    data.nextChargeAt = null;
  }
  const updated = await db.recurringDonationPlan.update({ where: { id: planId }, data });
  await audit({
    actorUserId: actor.userId,
    action: `recurring.plan_${action}d`,
    entityType: "RecurringDonationPlan",
    entityId: planId,
    before: { status: plan.status },
    after: data,
    requestId: meta?.requestId,
    ip: meta?.ip,
  });
  return updated;
}

// Office-side controls (recurring.manage)
export async function officeTransitionPlan(planId: string, action: "pause" | "resume" | "cancel", actor: { userId: string }, reason?: string, meta?: RequestMeta) {
  const plan = await db.recurringDonationPlan.findUnique({ where: { id: planId } });
  if (!plan) throw errors.notFound("Plan not found");
  return transitionOwnPlan(planId, action, { userId: plan.userId }, reason, meta).then(async (updated) => {
    // re-audit under the office actor (own-transition audited the donor)
    await audit({ actorUserId: actor.userId, action: `recurring.office_${action}`, entityType: "RecurringDonationPlan", entityId: planId, after: { status: updated.status, reason }, requestId: meta?.requestId, ip: meta?.ip });
    return updated;
  });
}

export async function listPlansOffice(opts: { status?: string; q?: string; page: number; pageSize: number }) {
  const where = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q
      ? {
          OR: [
            { planNo: { contains: opts.q } },
            { donorProfile: { person: { OR: [{ firstName: { contains: opts.q } }, { lastName: { contains: opts.q } }] } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.recurringDonationPlan.count({ where }),
    db.recurringDonationPlan.findMany({
      where,
      include: { donorProfile: { include: { person: { select: { firstName: true, lastName: true } } } } },
      orderBy: [{ status: "asc" }, { nextChargeAt: "asc" }],
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    total,
    rows: rows.map((p) => ({
      id: p.id,
      planNo: p.planNo,
      donorLabel: `${p.donorProfile.person.firstName} ${p.donorProfile.person.lastName}`,
      donorProfileId: p.donorProfileId,
      amountToman: p.amountToman,
      frequency: p.frequency,
      status: p.status,
      restriction: p.restriction,
      nextChargeAt: p.nextChargeAt,
      lastChargeAt: p.lastChargeAt,
      failureCount: p.failureCount,
      startOn: p.startOn,
      endOn: p.endOn,
    })),
  };
}

// ---------------------------------------------------------------------------
// Charge runner — the recurring engine
// ---------------------------------------------------------------------------
export interface ChargeRunSummary {
  due: number;
  charged: number;
  succeeded: number;
  failed: number;
  paused: number;
  details: Array<{ planNo: string; outcome: "success" | "failure" | "paused" | "skipped"; donationNo?: string; error?: string }>;
}

/**
 * Process every active, due plan. `force` bypasses the due-date filter for
 * tests/demos (audited). Each charge follows the identical signed-callback
 * verification pipeline as online donations.
 */
export async function runDueCharges(actor: { userId: string } | null, meta: RequestMeta, force = false): Promise<ChargeRunSummary> {
  const now = new Date();
  const maxFailures = await setting<number>("recurring.max_failures", 3);
  const retryDays = await setting<number>("recurring.retry_days", 3);
  const due = await db.recurringDonationPlan.findMany({
    where: { status: "active", ...(force ? {} : { nextChargeAt: { lte: now } }) },
    include: { donorProfile: { include: { person: { select: { firstName: true, lastName: true } } } } },
    take: 100,
  });
  const summary: ChargeRunSummary = { due: due.length, charged: 0, succeeded: 0, failed: 0, paused: 0, details: [] };

  for (const plan of due) {
    summary.charged++;
    // Sandbox test hook (documented): plan.sandboxNextOutcome forces failure.
    const outcome = plan.sandboxNextOutcome === "failure" ? "failure" : "success";
    const donation = await db.donation.create({
      data: {
        donationNo: await (await import("@/modules/codes")).nextDonationNo(),
        donorProfileId: plan.donorProfileId,
        userId: plan.userId,
        recurringPlanId: plan.id,
        type: "recurring",
        restriction: plan.restriction,
        caseId: plan.caseId,
        campaignId: plan.campaignId,
        isMonetary: true,
        amountToman: plan.amountToman,
        channel: "recurring_auto",
        isAnonymous: plan.donorProfile.isAnonymousPublic,
        status: "pending",
        gatewayName: SANDBOX_GATEWAY,
      },
    });
    const authority = newAuthority();
    const tx = await db.paymentTransaction.create({
      data: {
        donationId: donation.id,
        gateway: SANDBOX_GATEWAY,
        authority,
        idempotencyKey: `rec-${plan.id}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        amountToman: plan.amountToman,
        status: "initiated",
        expiresAt: new Date(Date.now() + TRANSACTION_TTL_MS),
      },
    });
    if (outcome === "success") {
      const params = { authority, status: "success" as const, referenceNo: newReferenceNo(), amount: plan.amountToman, ts: Date.now() };
      await import("@/modules/donations/donations.service").then(async (m) => {
        await m.handlePaymentCallback(params, signCallback(params), meta);
      });
      await db.recurringDonationPlan.update({
        where: { id: plan.id },
        data: {
          lastChargeAt: now,
          failureCount: 0,
          nextChargeAt: nextChargeDate(plan.frequency as Frequency, now, plan.dayOfMonth, plan.dayOfWeek),
          sandboxNextOutcome: null,
        },
      });
      await db.donation.update({ where: { id: donation.id }, data: { verifiedAt: now } });
      if (plan.restriction === "case" && plan.caseId) await recomputeCaseCollected(plan.caseId);
      if (plan.restriction === "campaign" && plan.campaignId) await checkCampaignMilestones(plan.campaignId);
      summary.succeeded++;
      summary.details.push({ planNo: plan.planNo, outcome: "success", donationNo: donation.donationNo });
    } else {
      await db.paymentTransaction.update({
        where: { id: tx.id },
        data: { status: "failed", failureReason: "provider_declined", completedAt: now },
      });
      await db.donation.update({ where: { id: donation.id }, data: { status: "failed" } });
      const failures = plan.failureCount + 1;
      const shouldPause = failures >= maxFailures;
      await db.recurringDonationPlan.update({
        where: { id: plan.id },
        data: shouldPause
          ? { failureCount: failures, status: "paused", nextChargeAt: null, sandboxNextOutcome: null }
          : { failureCount: failures, nextChargeAt: new Date(now.getTime() + retryDays * 86_400_000), sandboxNextOutcome: null },
      });
      summary.failed++;
      if (shouldPause) summary.paused++;
      summary.details.push({ planNo: plan.planNo, outcome: shouldPause ? "paused" : "failure", donationNo: donation.donationNo });
      await dispatchNotification({
        kind: shouldPause ? "recurring_paused" : "recurring_charge_failed",
        userId: plan.userId,
        donorProfileId: plan.donorProfileId,
        titleFa: shouldPause ? "کمک مستمر شما متوقف شد" : "پرداخت کمک مستمر ناموفق بود",
        bodyFa: shouldPause
          ? `پس از ${failures} تلاش ناموفق، طرح ${plan.planNo} متوقف شد. با شارژ مجدد حساب و فعال‌سازی دوباره، حمایت شما ادامه می‌یابد.`
          : `پرداخت طرح ${plan.planNo} ناموفق بود؛ تلاش مجدد پس از ${retryDays} روز انجام می‌شود.`,
        link: "/account/recurring",
        relatedType: "RecurringDonationPlan",
        relatedId: plan.id,
      });
    }
  }
  await audit({
    actorUserId: actor?.userId ?? null,
    action: "recurring.charges_run",
    entityType: "RecurringDonationPlan",
    after: { due: summary.due, succeeded: summary.succeeded, failed: summary.failed, paused: summary.paused, force },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return summary;
}

export async function getPlanCharges(planId: string, actor?: { userId: string }) {
  const plan = await db.recurringDonationPlan.findUnique({ where: { id: planId } });
  if (!plan) throw errors.notFound("Plan not found");
  if (actor && plan.userId !== actor.userId) throw errors.notFound("Plan not found");
  const donations = await db.donation.findMany({
    where: { recurringPlanId: planId },
    include: { receipt: { select: { receiptNo: true } } },
    orderBy: { donatedAt: "desc" },
  });
  return { plan: { planNo: plan.planNo, status: plan.status, amountToman: plan.amountToman, failureCount: plan.failureCount }, charges: donations };
}

export async function issuePlanReceipt(donationId: string, actor: { userId: string }, meta: RequestMeta) {
  return issueReceipt(donationId, actor.userId, meta);
}

export { autoAllocateRestricted };
