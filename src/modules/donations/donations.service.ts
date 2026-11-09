/**
 * Donation lifecycle (Stage 3 §1–2, §4) — intents, gateway payments, office
 * recording, receipts, refunds, listings.
 *
 * HARD RULES (owner STAGE 3 §4):
 *  - A frontend success message is never proof of payment; only the verified
 *    gateway callback moves a donation to `verified` (D-018).
 *  - Callbacks are idempotent: duplicate/replayed callbacks are no-ops.
 *  - Amount mismatches and bad signatures fail loudly and are audited.
 *  - Refunds separate proposal from approval (SoD) and processing requires
 *    allocations to be reversed first (funding truth, D-017).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { randomUUID } from "node:crypto";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextDonationNo, nextReceiptNo, nextDonorCode } from "@/modules/codes";
import {
  SANDBOX_GATEWAY,
  TRANSACTION_TTL_MS,
  newAuthority,
  newReferenceNo,
  gatewayEnabled,
  paymentPageUrl,
  verifyCallbackSignature,
  redactCallbackPayload,
  type CallbackParams,
} from "@/modules/donations/gateway";
import { autoAllocateRestricted, allocatedBalance, type DbClient } from "@/modules/donations/allocations.service";
import { dispatchNotification, notifyRoleUsers } from "@/modules/donations/notify.service";

export const DONATION_TYPES = ["general", "case", "campaign", "recurring", "corporate", "in_kind"] as const;
export const DONATION_CHANNELS = ["online_gateway", "bank_transfer", "pos", "cash", "in_kind", "recurring_auto", "other"] as const;
export const DONATION_STATUSES = ["pending", "verified", "failed", "refunded", "partially_refunded", "cancelled"] as const;
export const RESTRICTIONS = ["unrestricted", "case", "campaign", "program"] as const;

const PHONE_RE = /^09\d{9}$/;

export interface DonationIntentInput {
  amountToman: number;
  type: "general" | "case" | "campaign";
  caseId?: string;
  campaignId?: string;
  isAnonymous?: boolean;
  note?: string;
  guest?: { firstName: string; lastName: string; phone: string; email?: string };
}

interface IdentityInput {
  userId?: string | null;
  personId?: string | null;
}

/** Resolve (or create) the donor persona behind an intent. */
async function ensureDonor(input: IdentityInput, guest?: DonationIntentInput["guest"]): Promise<string | null> {
  if (input.personId || input.userId) {
    const user = input.userId ? await db.user.findUnique({ where: { id: input.userId }, select: { personId: true } }) : null;
    const personId = input.personId ?? user?.personId;
    if (!personId) return null;
    return ensureProfileForPerson(personId);
  }
  if (guest) {
    const phone = guest.phone.replace(/[\s-]/g, "");
    if (!PHONE_RE.test(phone)) throw errors.validationFa("Guest phone must be a valid Iranian mobile", "شماره موبایل معتبر وارد کنید.");
    if (!guest.firstName?.trim() || !guest.lastName?.trim()) {
      throw errors.validationFa("Guest name required", "برای کمک بدون حساب، نام و نام خانوادگی لازم است.");
    }
    let person = await db.person.findUnique({ where: { phone } });
    if (!person) {
      person = await db.person.create({
        data: {
          firstName: guest.firstName.trim(),
          lastName: guest.lastName.trim(),
          phone,
          email: guest.email?.trim() || null,
          preferredChannel: "sms",
          verificationStatus: "unverified",
          registrationSource: "public_portal",
          dedupKey: `guest-donor:${randomUUID()}`,
          relations: { create: [{ kind: "donor" }] },
        },
      });
    }
    return ensureProfileForPerson(person.id);
  }
  return null;
}

export async function ensureProfileForPerson(personId: string): Promise<string> {
  const existing = await db.donorProfile.findUnique({ where: { personId } });
  if (existing) return existing.id;
  await db.personRelation.upsert({
    where: { personId_kind: { personId, kind: "donor" } },
    create: { personId, kind: "donor" },
    update: {},
  });
  const dp = await db.donorProfile.create({ data: { personId, donorCode: await nextDonorCode() } });
  return dp.id;
}

// ---------------------------------------------------------------------------
// Public donation intent (guest or portal user) — creates pending donation +
// payment transaction and returns the hosted payment URL.
// ---------------------------------------------------------------------------
export async function createDonationIntent(
  input: DonationIntentInput,
  identity: IdentityInput,
  idempotencyKey: string | null,
  meta: RequestMeta,
): Promise<{ donationNo: string; donationId: string; authority: string; paymentUrl: string; replay: boolean }> {
  if (!(await gatewayEnabled())) {
    throw errors.business("Online payments are temporarily disabled", "پرداخت اینترنتی موقتاً غیرفعال است.");
  }
  if (!Number.isInteger(input.amountToman) || input.amountToman < 10_000) {
    throw errors.validationFa("Minimum online donation is 10,000 Toman", "حداقل مبلغ کمک اینترنتی ۱۰٬۰۰۰ تومان است.");
  }
  if (!["general", "case", "campaign"].includes(input.type)) {
    throw errors.validation("type must be general | case | campaign");
  }

  // Target validation
  let restriction: string = "unrestricted";
  if (input.type === "campaign") {
    if (!input.campaignId) throw errors.validation("campaignId required");
    const c = await db.campaign.findUnique({ where: { id: input.campaignId }, select: { id: true, status: true, visibility: true, deletedAt: true } });
    if (!c || c.deletedAt || c.status !== "active" || c.visibility === "private") {
      throw errors.business("Campaign is not accepting donations", "این کمپین در حال حاضر پذیرش کمک ندارد.");
    }
    restriction = "campaign";
  } else if (input.type === "case") {
    if (!input.caseId) throw errors.validation("caseId required");
    const c = await db.supportCase.findUnique({ where: { id: input.caseId }, select: { id: true, status: true } });
    if (!c || ["closed", "rejected", "suspended"].includes(c.status)) {
      throw errors.business("Case is not accepting donations", "این پرونده در حال حاضر پذیرش کمک ندارد.");
    }
    restriction = "case";
  }

  // Idempotent replay returns the original intent untouched (API_SPEC §7)
  if (idempotencyKey) {
    const existing = await db.paymentTransaction.findFirst({
      where: { idempotencyKey, subjectType: "donation" },
      include: { donation: { select: { donationNo: true, id: true, status: true } } },
    });
    if (existing && existing.donation) {
      return {
        donationNo: existing.donation.donationNo,
        donationId: existing.donation.id,
        authority: existing.authority,
        paymentUrl: paymentPageUrl(existing.authority),
        replay: existing.donation.status === "pending",
      };
    }
  }

  const donorProfileId = await ensureDonor(identity, input.guest);
  const donorProfile = donorProfileId ? await db.donorProfile.findUnique({ where: { id: donorProfileId }, include: { person: { select: { firstName: true, lastName: true, phone: true } } } }) : null;

  const donation = await db.donation.create({
    data: {
      donationNo: await nextDonationNo(),
      donorProfileId,
      userId: identity.userId ?? null,
      type: input.type,
      restriction,
      caseId: input.type === "case" ? input.caseId : null,
      campaignId: input.type === "campaign" ? input.campaignId : null,
      isMonetary: true,
      amountToman: input.amountToman,
      channel: "online_gateway",
      isAnonymous: input.isAnonymous ?? false,
      status: "pending",
      gatewayName: SANDBOX_GATEWAY,
      donorNameSnapshot: donorProfile ? `${donorProfile.person.firstName} ${donorProfile.person.lastName}` : null,
      donorPhoneSnapshot: donorProfile?.person.phone ?? input.guest?.phone ?? null,
      note: input.note,
    },
  });

  const authority = newAuthority();
  await db.paymentTransaction.create({
    data: {
      donationId: donation.id,
      gateway: SANDBOX_GATEWAY,
      authority,
      idempotencyKey: idempotencyKey || `auto-${randomUUID()}`,
      amountToman: input.amountToman,
      status: "initiated",
      expiresAt: new Date(Date.now() + TRANSACTION_TTL_MS),
    },
  });
  await audit({
    actorUserId: identity.userId ?? null,
    action: "donation.intent_created",
    entityType: "Donation",
    entityId: donation.id,
    after: { donationNo: donation.donationNo, amountToman: input.amountToman, type: input.type, restriction, anonymous: donation.isAnonymous },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { donationNo: donation.donationNo, donationId: donation.id, authority, paymentUrl: paymentPageUrl(authority), replay: false };
}

// ---------------------------------------------------------------------------
// THE verification path — only this may mark a donation/order verified.
// Stage 4 (D-020): the pipeline is subject-aware — `donation` (Stage 3) or
// `order` (shop checkout). Signature → amount → idempotency → expiry, then the
// subject-specific side effects run.
// ---------------------------------------------------------------------------
export interface CallbackResult {
  subjectType: "donation" | "order";
  donationNo?: string;
  donationId?: string;
  orderNo?: string;
  orderId?: string;
  status: "verified" | "failed" | "already_verified" | "already_failed";
  receiptNo?: string;
  invoiceNo?: string;
}

export async function handlePaymentCallback(
  params: CallbackParams,
  signature: string,
  meta: RequestMeta,
): Promise<CallbackResult> {
  // 1. Signature first — unsigned/forged callbacks never touch state.
  if (!verifyCallbackSignature(params, signature)) {
    await audit({ action: "payment.callback.invalid_signature", entityType: "PaymentTransaction", entityId: params.authority, success: false, requestId: meta.requestId, ip: meta.ip, after: redactCallbackPayload({ ...params, sig: signature }) });
    throw errors.business("Invalid callback signature", "امضای بازگشت درگاه معتبر نیست.");
  }

  const tx = await db.paymentTransaction.findUnique({
    where: { authority: params.authority },
    include: { donation: true, order: true },
  });
  if (!tx) throw errors.notFound("Transaction not found");

  // 2. Amount tamper check.
  if (params.amount !== tx.amountToman) {
    await db.paymentTransaction.update({
      where: { id: tx.id },
      data: { status: "failed", failureReason: "amount_mismatch", callbackPayloadJson: redactCallbackPayload({ ...params, sig: signature }), completedAt: new Date() },
    });
    await audit({ action: "payment.callback.amount_mismatch", entityType: "PaymentTransaction", entityId: tx.id, success: false, requestId: meta.requestId, ip: meta.ip, after: { expected: tx.amountToman, received: params.amount } });
    throw errors.business("Callback amount mismatch", "مبلغ بازگشتی از درگاه با تراکنش مطابقت ندارد.");
  }

  const subjectLabel = tx.subjectType === "order" ? tx.order?.orderNo : tx.donation?.donationNo;

  // 3. Idempotency — duplicate callbacks are no-ops.
  if (tx.status === "success") {
    if (tx.subjectType === "order") {
      return { subjectType: "order", orderNo: tx.order?.orderNo, orderId: tx.orderId ?? undefined, status: tx.order?.status !== "pending_payment" ? "already_verified" : "verified" };
    }
    return { subjectType: "donation", donationNo: tx.donation?.donationNo, donationId: tx.donationId ?? undefined, status: tx.donation?.status === "verified" ? "already_verified" : "verified" };
  }
  if (tx.status === "failed") {
    return tx.subjectType === "order"
      ? { subjectType: "order", orderNo: tx.order?.orderNo, orderId: tx.orderId ?? undefined, status: "already_failed" }
      : { subjectType: "donation", donationNo: tx.donation?.donationNo, donationId: tx.donationId ?? undefined, status: "already_failed" };
  }
  if (tx.status === "expired" || tx.expiresAt < new Date()) {
    if (tx.status !== "expired") {
      await db.paymentTransaction.update({ where: { id: tx.id }, data: { status: "expired" } });
    }
    throw errors.business("Transaction expired", "مهلت این پرداخت پایان یافته است.");
  }

  if (params.status === "success") {
    await db.paymentTransaction.update({
      where: { id: tx.id },
      data: { status: "success", referenceNo: params.referenceNo, completedAt: new Date(), verifiedAt: new Date(), callbackPayloadJson: redactCallbackPayload({ ...params, sig: signature }) },
    });

    // --- Order subject (Stage 4) ------------------------------------------
    if (tx.subjectType === "order" && tx.orderId) {
      const { onOrderPaymentSettled } = await import("@/modules/shop/orders.service");
      await onOrderPaymentSettled(
        { id: tx.id, orderId: tx.orderId, referenceNo: params.referenceNo, gateway: tx.gateway },
        true,
        meta,
      );
      const fresh = await db.order.findUnique({ where: { id: tx.orderId }, include: { invoice: true } });
      await audit({
        actorUserId: fresh?.userId ?? null,
        action: "payment.verified",
        entityType: "Order",
        entityId: tx.orderId,
        after: { orderNo: fresh?.orderNo, amountToman: tx.amountToman, referenceNo: params.referenceNo, gateway: tx.gateway },
        requestId: meta.requestId,
        ip: meta.ip,
      });
      return { subjectType: "order", orderNo: fresh?.orderNo, orderId: tx.orderId, status: "verified", invoiceNo: fresh?.invoice?.invoiceNo };
    }

    // --- Donation subject (Stage 3) ---------------------------------------
    // S7-I3: verified + receipt + auto-allocation commit ATOMICALLY; the
    // ledger bridge and notifications are post-commit best-effort (posting is
    // idempotent with the sync back-fill, receipts/allocation re-run safely).
    const donationId = tx.donationId!;
    const { donation, receipt, alloc } = await db.$transaction(async (trx) => {
      const donation = await trx.donation.update({
        where: { id: donationId },
        data: { status: "verified", verifiedAt: new Date() },
      });
      const receipt = await issueReceipt(donation.id, null, meta, trx);
      const alloc = await autoAllocateRestricted(donation.id, meta, trx);
      return { donation, receipt, alloc };
    });
    if (alloc?.targetType === "campaign" && alloc.campaignId) {
      const { checkCampaignMilestones } = await import("@/modules/donations/allocations.service");
      await checkCampaignMilestones(alloc.campaignId).catch(() => undefined);
    }
    // Stage 5 bridge: best-effort ledger posting (income | restricted fund).
    const { tryPost, postDonationIncome } = await import("@/modules/finance/posting.service");
    await tryPost(() => postDonationIncome(donation.id, meta), `Donation:${donation.id}`);
    await audit({
      actorUserId: donation.userId,
      action: "payment.verified",
      entityType: "Donation",
      entityId: donation.id,
      after: { donationNo: donation.donationNo, amountToman: donation.amountToman, referenceNo: params.referenceNo, gateway: tx.gateway },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    await dispatchNotification({
      kind: "donation_success",
      userId: donation.userId,
      donorProfileId: donation.donorProfileId,
      sponsorId: donation.sponsorId,
      titleFa: "پرداخت شما با موفقیت تأیید شد",
      bodyFa: `کمک شما به شماره ${donation.donationNo} به مبلغ ${donation.amountToman.toLocaleString("en-US")} تومان تأیید شد. رسید شماره ${receipt?.receiptNo ?? "—"} صادر گردید.`,
      link: "/account/donations",
      relatedType: "Donation",
      relatedId: donation.id,
    });
    return { subjectType: "donation", donationNo: donation.donationNo, donationId: donation.id, status: "verified", receiptNo: receipt?.receiptNo };
  }

  // failure path
  await db.paymentTransaction.update({
    where: { id: tx.id },
    data: { status: "failed", failureReason: "gateway_failed", referenceNo: params.referenceNo, completedAt: new Date(), callbackPayloadJson: redactCallbackPayload({ ...params, sig: signature }) },
  });

  if (tx.subjectType === "order" && tx.orderId) {
    const { onOrderPaymentSettled } = await import("@/modules/shop/orders.service");
    await onOrderPaymentSettled({ id: tx.id, orderId: tx.orderId, referenceNo: params.referenceNo, gateway: tx.gateway }, false, meta);
    const fresh = await db.order.findUnique({ where: { id: tx.orderId }, select: { orderNo: true, id: true } });
    void subjectLabel;
    return { subjectType: "order", orderNo: fresh?.orderNo, orderId: tx.orderId, status: "failed" };
  }

  await db.donation.update({ where: { id: tx.donationId! }, data: { status: "failed" } });
  await audit({
    actorUserId: tx.donation?.userId,
    action: "payment.failed",
    entityType: "Donation",
    entityId: tx.donationId!,
    success: false,
    after: { donationNo: subjectLabel, referenceNo: params.referenceNo },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  await dispatchNotification({
    kind: "donation_failed",
    userId: tx.donation?.userId,
    donorProfileId: tx.donation?.donorProfileId,
    titleFa: "پرداخت ناموفق بود",
    bodyFa: `پرداخت برای کمک ${subjectLabel} ناموفق بود. در صورت کسر وجه، مبلغ حداکثر تا ۷۲ ساعت بازگشت داده می‌شود.`,
    link: "/donate",
    relatedType: "Donation",
    relatedId: tx.donationId!,
  });
  return { subjectType: "donation", donationNo: tx.donation?.donationNo, donationId: tx.donationId ?? undefined, status: "failed" };
}

/** Expire stale initiated transactions (lazy sweep on status reads).
 *  S7-P2: throttled to once per minute — the public result-poller fires every
 *  ~2.5s and previously re-ran the full sweep on EVERY poll; status flips are
 *  also batched via updateMany before the per-order cancel work. */
let lastExpireSweepAt = 0;
const EXPIRE_SWEEP_MIN_INTERVAL_MS = 60_000;

export async function expireStaleTransactions(force = false): Promise<number> {
  const now = Date.now();
  if (!force && now - lastExpireSweepAt < EXPIRE_SWEEP_MIN_INTERVAL_MS) return 0;
  lastExpireSweepAt = now;
  const stale = await db.paymentTransaction.findMany({
    where: { status: { in: ["initiated", "redirected"] }, expiresAt: { lt: new Date() } },
    select: { id: true, donationId: true, orderId: true, subjectType: true },
    take: 200,
  });
  if (stale.length === 0) return 0;
  // Batch the status flip; order/donation side effects remain per-row.
  await db.paymentTransaction.updateMany({
    where: { id: { in: stale.map((s) => s.id) }, status: { in: ["initiated", "redirected"] } },
    data: { status: "expired", failureReason: "expired" },
  });
  for (const tx of stale) {
    if (tx.subjectType === "order" && tx.orderId) {
      const order = await db.order.findUnique({ where: { id: tx.orderId }, select: { id: true, status: true } });
      if (order && order.status === "pending_payment") {
        await db.$transaction(async (trx) => {
          await trx.order.update({ where: { id: order.id }, data: { status: "cancelled", cancelledAt: new Date(), cancelReason: "payment_expired" } });
          await trx.orderStatusHistory.create({ data: { orderId: order.id, fromStatus: "pending_payment", toStatus: "cancelled", note: "انقضای مهلت پرداخت", actorUserId: null } });
          const { releaseReservationsInTx } = await import("@/modules/shop/inventory.service");
          await releaseReservationsInTx(trx, order.id);
        });
      }
    } else if (tx.donationId) {
      await db.donation.updateMany({ where: { id: tx.donationId, status: "pending" }, data: { status: "cancelled" } });
    }
  }
  return stale.length;
}

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------
export async function issueReceipt(donationId: string, issuedById: string | null, meta: RequestMeta, client?: DbClient) {
  const dbc = client ?? db;
  const existing = await dbc.donationReceipt.findUnique({ where: { donationId } });
  if (existing) return existing;
  const donation = await dbc.donation.findUnique({
    where: { id: donationId },
    include: { donorProfile: { include: { person: { select: { firstName: true, lastName: true } } } } },
  });
  if (!donation) throw errors.notFound("Donation not found");
  const donorLabel = donation.isAnonymous
    ? "خیر ناشناس"
    : donation.donorProfile
      ? `${donation.donorProfile.person.firstName} ${donation.donorProfile.person.lastName}`
      : donation.donorNameSnapshot || "خیر";
  const receipt = await dbc.donationReceipt.create({
    data: {
      receiptNo: await nextReceiptNo(),
      donationId,
      amountToman: donation.amountToman,
      donorLabelFa: donorLabel,
      issuedById,
    },
  });
  await audit({
    actorUserId: issuedById,
    action: "donation.receipt.issued",
    entityType: "DonationReceipt",
    entityId: receipt.id,
    after: { receiptNo: receipt.receiptNo, donationNo: donation.donationNo },
    requestId: meta.requestId,
    ip: meta.ip,
  }, dbc);
  return receipt;
}

// ---------------------------------------------------------------------------
// Office recording — evidence-based channels are verified at entry (audited)
// ---------------------------------------------------------------------------
export interface OfficeDonationInput {
  donorProfileId?: string;
  guest?: { firstName: string; lastName: string; phone: string; email?: string };
  type: "general" | "case" | "campaign" | "program" | "corporate" | "in_kind";
  caseId?: string;
  campaignId?: string;
  programId?: string;
  sponsorId?: string;
  channel: Exclude<(typeof DONATION_CHANNELS)[number], "online_gateway" | "recurring_auto">;
  isAnonymous?: boolean;
  amountToman?: number;
  inKindDescription?: string;
  inKindValueToman?: number;
  note?: string;
}

export async function recordOfficeDonation(input: OfficeDonationInput, actor: { userId: string }, meta: RequestMeta) {
  const isInKind = input.channel === "in_kind";
  if (isInKind) {
    if (!input.inKindDescription?.trim()) throw errors.validationFa("inKindDescription required", "شرح کمک غیرنقدی الزامی است.");
  } else if (!Number.isInteger(input.amountToman) || (input.amountToman ?? 0) <= 0) {
    throw errors.validationFa("amountToman must be a positive integer", "مبلغ باید عددی مثبت باشد.");
  }

  let donorProfileId: string | null = input.donorProfileId ?? null;
  if (!donorProfileId && input.guest) {
    donorProfileId = await ensureDonor({}, input.guest);
  }
  if (donorProfileId) {
    const dp = await db.donorProfile.findUnique({ where: { id: donorProfileId } });
    if (!dp) throw errors.validation("donorProfileId not found");
  }
  if (input.type === "campaign" && input.campaignId) {
    const c = await db.campaign.findUnique({ where: { id: input.campaignId }, select: { status: true } });
    if (!c || !["active", "scheduled", "paused", "completed"].includes(c.status)) {
      throw errors.business("Campaign is not accepting donations", "کمپین مقصد پذیرش کمک نیست.");
    }
  }
  if (input.type === "program") {
    // Stage 7: program-restricted gifts are recorded by the office (public
    // online checkout stays case/campaign/general). Auto-allocated to the
    // program on verification (allocations.service autoAllocateRestricted).
    if (!input.programId) throw errors.validationFa("programId required", "شناسهٔ برنامه الزامی است.");
    const p = await db.empowermentProgram.findUnique({ where: { id: input.programId }, select: { status: true } });
    if (!p || !["active", "paused", "completed"].includes(p.status)) {
      throw errors.business("Program is not accepting donations", "برنامهٔ مقصد پذیرش کمک نیست.");
    }
  }
  if (input.type === "case" && input.caseId) {
    const c = await db.supportCase.findUnique({ where: { id: input.caseId }, select: { status: true } });
    if (!c || ["closed", "rejected", "suspended"].includes(c.status)) {
      throw errors.business("Case is not accepting donations", "پرونده مقصد پذیرش کمک نیست.");
    }
  }

  const restriction = input.type === "case" ? "case" : input.type === "campaign" ? "campaign" : input.type === "program" ? "program" : "unrestricted";
  const donation = await db.donation.create({
    data: {
      donationNo: await nextDonationNo(),
      donorProfileId: donorProfileId ?? null,
      sponsorId: input.type === "corporate" ? input.sponsorId ?? null : null,
      type: input.type,
      restriction,
      caseId: input.caseId ?? null,
      campaignId: input.campaignId ?? null,
      programId: input.type === "program" ? input.programId ?? null : null,
      isMonetary: !isInKind,
      amountToman: isInKind ? 0 : input.amountToman!,
      inKindDescription: isInKind ? input.inKindDescription : null,
      inKindValueToman: isInKind ? input.inKindValueToman ?? null : null,
      channel: input.channel,
      isAnonymous: input.isAnonymous ?? false,
      status: "verified", // office-recorded with evidence; audited with actor
      gatewayName: null,
      donatedAt: new Date(),
      verifiedAt: new Date(),
      verifiedById: actor.userId,
      createdById: actor.userId,
      note: input.note,
    },
  });
  // S7-I3: office-recorded donation + receipt + auto-allocation are atomic.
  const { receipt, alloc } = await db.$transaction(async (tx) => {
    const receipt = await issueReceipt(donation.id, actor.userId, meta, tx);
    const alloc = await autoAllocateRestricted(donation.id, meta, tx);
    return { receipt, alloc };
  });
  await audit({
    actorUserId: actor.userId,
    action: "donation.recorded_office",
    entityType: "Donation",
    entityId: donation.id,
    after: { donationNo: donation.donationNo, amountToman: donation.amountToman, channel: input.channel, type: input.type, isMonetary: donation.isMonetary },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  if (alloc?.targetType === "campaign" && alloc.campaignId) {
    const { checkCampaignMilestones } = await import("@/modules/donations/allocations.service");
    await checkCampaignMilestones(alloc.campaignId).catch(() => undefined);
  }
  // Stage 5 bridge: best-effort ledger posting for office-recorded gifts.
  const { tryPost, postDonationIncome } = await import("@/modules/finance/posting.service");
  await tryPost(() => postDonationIncome(donation.id, meta), `Donation:${donation.id}`);
  return { donation, receipt };
}

// ---------------------------------------------------------------------------
// Refunds — propose (finance) / decide (approver, SoD) / process
// ---------------------------------------------------------------------------
export async function proposeRefund(input: { donationId: string; amountToman: number; reason: string }, proposer: { userId: string }, meta: RequestMeta) {
  const donation = await db.donation.findUnique({ where: { id: input.donationId } });
  if (!donation) throw errors.notFound("Donation not found");
  if (!["verified", "partially_refunded"].includes(donation.status)) {
    throw errors.business("Only verified donations can be refunded", "فقط کمک‌های تأییدشده قابل بازگشت هستند.");
  }
  if (!Number.isInteger(input.amountToman) || input.amountToman <= 0) {
    throw errors.validation("amountToman must be positive");
  }
  const refundable = donation.amountToman - donation.refundedToman;
  if (input.amountToman > refundable) {
    throw errors.business(`Refund exceeds refundable balance (${refundable})`, "مبلغ بازگشت از مانده قابل بازگشت بیشتر است.");
  }
  const balance = await allocatedBalance(input.donationId);
  if (balance > 0) {
    throw errors.business("Reverse all allocations before refunding", "ابتدا تخصیص‌های این کمک را برگردانید؛ سپس بازگشت وجه ممکن است.");
  }
  const refund = await db.refund.create({
    data: { donationId: input.donationId, amountToman: input.amountToman, reason: input.reason, proposedById: proposer.userId },
  });
  await audit({
    actorUserId: proposer.userId,
    action: "refund.proposed",
    entityType: "Refund",
    entityId: refund.id,
    after: { donationId: input.donationId, amountToman: input.amountToman, reason: input.reason },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  await notifyRoleUsers(["FINANCE_MANAGER", "CEO"], "درخواست بازگشت وجه ثبت شد", `پیشنهاد بازگشت ${input.amountToman.toLocaleString("en-US")} تومانی برای کمک ${donation.donationNo} در انتظار تأیید است.`, "/office/donations");
  return refund;
}

export async function decideRefund(refundId: string, decision: "approve" | "reject", actor: { userId: string }, rejectionReason?: string, meta?: RequestMeta) {
  const refund = await db.refund.findUnique({ where: { id: refundId }, include: { donation: true } });
  if (!refund) throw errors.notFound("Refund not found");
  if (refund.status !== "proposed") throw errors.business("Refund already decided", "این درخواست قبلاً تعیین تکلیف شده است.");
  if (refund.proposedById === actor.userId) {
    throw errors.business("Separation of duties: proposer cannot approve", "تفکیک وظایف: پیشنهاددهنده نمی‌تواند همان درخواست را تأیید کند.");
  }
  const updated = await db.refund.update({
    where: { id: refundId },
    data:
      decision === "approve"
        ? { status: "approved", approvedById: actor.userId, approvedAt: new Date() }
        : { status: "rejected", approvedById: actor.userId, approvedAt: new Date(), rejectedReason: rejectionReason ?? null },
  });
  await audit({
    actorUserId: actor.userId,
    action: decision === "approve" ? "refund.approved" : "refund.rejected",
    entityType: "Refund",
    entityId: refundId,
    before: { status: "proposed" },
    after: { status: updated.status, rejectionReason: updated.rejectedReason },
    requestId: meta?.requestId,
    ip: meta?.ip,
  });
  await dispatchNotification({
    kind: "refund_update",
    userId: refund.donation.userId,
    donorProfileId: refund.donation.donorProfileId,
    titleFa: decision === "approve" ? "درخواست بازگشت وجه تأیید شد" : "درخواست بازگشت وجه رد شد",
    bodyFa: `درخواست بازگشت ${refund.amountToman.toLocaleString("en-US")} تومان برای کمک ${refund.donation.donationNo} ${decision === "approve" ? "تأیید و در حال پردازش است" : "رد شد"}.`,
    relatedType: "Donation",
    relatedId: refund.donationId,
  });
  return updated;
}

export async function processRefund(refundId: string, actor: { userId: string }, meta: RequestMeta) {
  const refund = await db.refund.findUnique({ where: { id: refundId }, include: { donation: true } });
  if (!refund) throw errors.notFound("Refund not found");
  if (refund.status !== "approved") throw errors.business("Only approved refunds can be processed", "فقط بازگشت‌های تأییدشده قابل پردازش هستند.");
  const balance = await allocatedBalance(refund.donationId);
  if (balance > 0) {
    throw errors.business("Allocations were re-added after approval — reverse them first", "تخصیص جدیدی ثبت شده است؛ ابتدا آن را برگردانید.");
  }
  // Sandbox gateway reversal is immediate; a real PSP would call its refund API here.
  const gatewayReference = `REV-${newReferenceNo()}`;
  const updated = await db.refund.update({
    where: { id: refundId },
    data: { status: "processed", processedAt: new Date(), gatewayReference },
  });
  const newRefunded = refund.donation.refundedToman + refund.amountToman;
  await db.donation.update({
    where: { id: refund.donationId },
    data: { refundedToman: newRefunded, status: newRefunded >= refund.donation.amountToman ? "refunded" : "partially_refunded" },
  });
  await db.paymentTransaction.updateMany({
    where: { donationId: refund.donationId, status: "success" },
    data: { status: "reversed" },
  });
  await audit({
    actorUserId: actor.userId,
    action: "refund.processed",
    entityType: "Refund",
    entityId: refundId,
    after: { gatewayReference, refundedToman: newRefunded },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  await dispatchNotification({
    kind: "refund_update",
    userId: refund.donation.userId,
    donorProfileId: refund.donation.donorProfileId,
    titleFa: "بازگشت وجه انجام شد",
    bodyFa: `مبلغ ${refund.amountToman.toLocaleString("en-US")} تومان برای کمک ${refund.donation.donationNo} بازگشت داده شد. شماره پیگیری: ${gatewayReference}`,
    relatedType: "Donation",
    relatedId: refund.donationId,
  });
  // Stage 5 bridge: best-effort refund posting (contra-income | restricted release).
  const { tryPost, postDonationRefund } = await import("@/modules/finance/posting.service");
  await tryPost(() => postDonationRefund(refundId, meta, actor.userId), `Refund:${refundId}`);
  return updated;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listDonations(opts: {
  q?: string; status?: string; type?: string; channel?: string;
  campaignId?: string; caseId?: string; sponsorId?: string; donorProfileId?: string;
  userId?: string; dateFrom?: Date; dateTo?: Date;
  page: number; pageSize: number;
}) {
  const nameFilter = opts.q
    ? {
        OR: [
          { donationNo: { contains: opts.q } },
          { donorProfile: { person: { OR: [{ firstName: { contains: opts.q } }, { lastName: { contains: opts.q } }] } } },
          { donorNameSnapshot: { contains: opts.q } },
        ],
      }
    : {};
  const where = {
    ...nameFilter,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.type ? { type: opts.type } : {}),
    ...(opts.channel ? { channel: opts.channel } : {}),
    ...(opts.campaignId ? { campaignId: opts.campaignId } : {}),
    ...(opts.caseId ? { caseId: opts.caseId } : {}),
    ...(opts.sponsorId ? { sponsorId: opts.sponsorId } : {}),
    ...(opts.donorProfileId ? { donorProfileId: opts.donorProfileId } : {}),
    ...(opts.userId ? { userId: opts.userId } : {}),
    ...(opts.dateFrom || opts.dateTo
      ? { donatedAt: { ...(opts.dateFrom ? { gte: opts.dateFrom } : {}), ...(opts.dateTo ? { lte: opts.dateTo } : {}) } }
      : {}),
  };
  const [total, rows, sums] = await Promise.all([
    db.donation.count({ where }),
    db.donation.findMany({
      where,
      include: {
        donorProfile: { include: { person: { select: { firstName: true, lastName: true } } } },
        sponsor: { select: { nameFa: true } },
        campaign: { select: { titleFa: true, campaignNo: true } },
        receipt: { select: { receiptNo: true } },
      },
      orderBy: { donatedAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    db.donation.aggregate({ where: { ...where, status: "verified", isMonetary: true }, _sum: { amountToman: true }, _count: true }),
  ]);
  return {
    total,
    verifiedSumToman: sums._sum.amountToman ?? 0,
    verifiedCount: sums._count,
    rows: rows.map((d) => ({
      id: d.id,
      donationNo: d.donationNo,
      donorLabel: d.isAnonymous
        ? "خیر ناشناس"
        : d.donorProfile
          ? `${d.donorProfile.person.firstName} ${d.donorProfile.person.lastName}`
          : d.donorNameSnapshot || d.sponsor?.nameFa || "—",
      isAnonymous: d.isAnonymous,
      donorProfileId: d.donorProfileId,
      sponsorNameFa: d.sponsor?.nameFa,
      type: d.type,
      restriction: d.restriction,
      isMonetary: d.isMonetary,
      amountToman: d.amountToman,
      inKindValueToman: d.inKindValueToman,
      channel: d.channel,
      status: d.status,
      campaignTitleFa: d.campaign?.titleFa,
      campaignId: d.campaignId,
      caseId: d.caseId,
      receiptNo: d.receipt?.receiptNo,
      donatedAt: d.donatedAt,
      verifiedAt: d.verifiedAt,
    })),
  };
}

export async function getDonationDetail(donationId: string) {
  const d = await db.donation.findUnique({
    where: { id: donationId },
    include: {
      donorProfile: { include: { person: { select: { id: true, firstName: true, lastName: true, phone: true } } } },
      sponsor: { select: { id: true, nameFa: true, sponsorCode: true } },
      campaign: { select: { id: true, campaignNo: true, titleFa: true } },
      recurringPlan: { select: { id: true, planNo: true } },
      transactions: { orderBy: { initiatedAt: "desc" } },
      allocations: { orderBy: { createdAt: "asc" } },
      refunds: { orderBy: { proposedAt: "desc" } },
      receipt: true,
    },
  });
  if (!d || d.deletedAt) throw errors.notFound("Donation not found");
  return d;
}

/** Public payment status by authority (result page polling — server truth).
 *  Stage 4: subject-aware — donations AND shop orders. */
export async function donationStatusByAuthority(authority: string) {
  await expireStaleTransactions();
  const tx = await db.paymentTransaction.findUnique({
    where: { authority },
    include: {
      donation: { select: { donationNo: true, status: true, amountToman: true, isAnonymous: true, receipt: { select: { receiptNo: true } } } },
      order: { select: { orderNo: true, status: true, totalToman: true, invoice: { select: { invoiceNo: true } } } },
    },
  });
  if (!tx) throw errors.notFound("Transaction not found");
  if (tx.subjectType === "order") {
    return {
      authority: tx.authority,
      amountToman: tx.amountToman,
      txStatus: tx.status,
      subjectType: "order" as const,
      orderNo: tx.order?.orderNo ?? null,
      orderStatus: tx.order?.status ?? null,
      invoiceNo: tx.order?.invoice?.invoiceNo ?? null,
      referenceNo: tx.referenceNo,
      expiresAt: tx.expiresAt,
    };
  }
  return {
    authority: tx.authority,
    amountToman: tx.amountToman,
    txStatus: tx.status,
    subjectType: "donation" as const,
    donationNo: tx.donation?.donationNo ?? null,
    donationStatus: tx.donation?.status ?? null,
    receiptNo: tx.donation?.receipt?.receiptNo ?? null,
    referenceNo: tx.referenceNo,
    expiresAt: tx.expiresAt,
  };
}
