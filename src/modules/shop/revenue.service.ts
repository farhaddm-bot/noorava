/**
 * Producer revenue share (owner STAGE 4 §5, D-021 + D-022).
 *
 * HARD RULES:
 *  - Percentages are NEVER hardcoded: policies are data. A policy is versioned
 *    and immutable once used — edits create a NEW version row (isActive swap).
 *  - Every sale snapshots the applied policy (id, version, full percentage
 *    lines and the calculation basis) on its ProducerEntitlement row.
 *  - Producer balances are never overwritten: ProducerLedgerEntry is an
 *    append-only SIGNED ledger; statements are computed as Σ rows.
 *  - Entitlement lifecycle: pending (order paid) → approved (finance) →
 *    payable (return window elapsed / no open returns) → paid (payout batch).
 *    Refunds write negative `reversal` ledger entries — history stays intact.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextPolicyNo, nextPayoutNo } from "@/modules/codes";
import { dispatchNotification } from "./notify.service";

export const POLICY_LINE_KEYS = ["producer", "foundation", "production_expense", "other"] as const;
export const ENTITLEMENT_STATUSES = ["pending", "approved", "payable", "paid", "reversed", "adjusted"] as const;

export interface PolicyLineInput { key: string; labelFa: string; percent: number }

function validateLines(lines: PolicyLineInput[]): { ok: true; sum: number } {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw errors.validationFa("At least one policy line is required", "حداقل یک ردیف سیاست لازم است.");
  }
  let sum = 0;
  let producerShare = 0;
  for (const line of lines) {
    if (!POLICY_LINE_KEYS.includes(line.key as never)) throw errors.validationFa("Unknown policy line key", "کلید ردیف سیاست نامعتبر است.");
    if (!Number.isFinite(line.percent) || line.percent <= 0 || line.percent > 100) {
      throw errors.validationFa("Percent must be within (0, 100]", "درصد باید بین صفر و ۱۰۰ باشد.");
    }
    sum += line.percent;
    if (line.key === "producer") producerShare += line.percent;
  }
  if (Math.round(sum * 100) !== 100 * 100) {
    throw errors.validationFa("Policy lines must sum to exactly 100%", "جمع درصدهای سیاست باید دقیقاً ۱۰۰ باشد.");
  }
  if (producerShare <= 0) {
    throw errors.validationFa("Producer share must be positive", "سهم تولیدگر باید مثبت باشد.");
  }
  return { ok: true, sum };
}

/** Resolve the effective policy for a product (product → category → producer → global). */
export async function resolvePolicyForProduct(productId: string): Promise<{ id: string; policyNo: string; version: number; linesJson: string; calcBasis: string; producerPercent: number }> {
  const product = await db.product.findUnique({ where: { id: productId }, select: { categoryId: true, producerId: true } });
  if (!product) throw errors.notFound("Product not found");
  const scopes: Array<Record<string, unknown>> = [{ scopeType: "product", productId }, { scopeType: "category", categoryId: product.categoryId }];
  if (product.producerId) scopes.push({ scopeType: "producer", producerId: product.producerId });
  scopes.push({ scopeType: "global" });
  for (const scope of scopes) {
    const policy = await db.revenueSharePolicy.findFirst({
      where: { ...scope, isActive: true } as never,
      orderBy: { version: "desc" },
    });
    if (policy) {
      const lines = JSON.parse(policy.linesJson) as Array<{ key: string; percent: number }>;
      return {
        id: policy.id, policyNo: policy.policyNo, version: policy.version,
        linesJson: policy.linesJson, calcBasis: policy.calcBasis,
        producerPercent: lines.filter((l) => l.key === "producer").reduce((s, l) => s + l.percent, 0),
      };
    }
  }
  throw errors.business("No revenue-share policy configured", "هیچ سیاست سهیم‌سازی پیکربندی نشده است.");
}

// ---------------------------------------------------------------------------
// Policy management (versioned)
// ---------------------------------------------------------------------------
export async function createPolicy(
  input: { nameFa: string; scopeType: string; categoryId?: string; productId?: string; producerId?: string; calcBasis?: string; lines: PolicyLineInput[]; note?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (!["global", "category", "product", "producer"].includes(input.scopeType)) throw errors.validation("Unknown scope type");
  validateLines(input.lines);
  // Only one active policy per scope: deactivate previous head.
  const scopeWhere = {
    scopeType: input.scopeType,
    ...(input.scopeType === "category" ? { categoryId: input.categoryId } : {}),
    ...(input.scopeType === "product" ? { productId: input.productId } : {}),
    ...(input.scopeType === "producer" ? { producerId: input.producerId } : {}),
  };
  // New version becomes the active head; previous rows stay for history
  // (used versions are immutable snapshots referenced by entitlements).
  await db.revenueSharePolicy.updateMany({ where: { ...scopeWhere, isActive: true } as never, data: { isActive: false } });
  const head = await db.revenueSharePolicy.findFirst({ where: scopeWhere as never, orderBy: { version: "desc" } });
  const policy = await db.revenueSharePolicy.create({
    data: {
      policyNo: await nextPolicyNo(),
      nameFa: input.nameFa,
      ...scopeWhere,
      calcBasis: input.calcBasis ?? "selling_price",
      linesJson: JSON.stringify(input.lines),
      version: (head?.version ?? 0) + 1,
      isActive: true,
      note: input.note,
      createdById: actor.userId,
    },
  });
  await audit({ actorUserId: actor.userId, action: "revenue.policy_created", entityType: "RevenueSharePolicy", entityId: policy.id, after: { policyNo: policy.policyNo, version: policy.version, scopeType: policy.scopeType }, requestId: meta.requestId, ip: meta.ip });
  return policy;
}

export async function listPolicies() {
  const rows = await db.revenueSharePolicy.findMany({ orderBy: [{ policyNo: "asc" }, { version: "desc" }] });
  return rows.map((p) => ({ ...p, lines: JSON.parse(p.linesJson) as PolicyLineInput[] }));
}

// ---------------------------------------------------------------------------
// Entitlement creation (called by the orders service when payment verifies)
// ---------------------------------------------------------------------------
export interface EntitlementSeed {
  producerId: string;
  orderId: string;
  orderItemId: string;
  productId: string;
  quantity: number;
  basisAmountToman: number;
}

/** Compute + create entitlement rows for a paid order (idempotent per item).
 *  S7-I1: the whole accrual (entitlement + append-only ledger entry + event)
 *  runs in ONE transaction — a crash can no longer leave an entitlement
 *  without its ledger row (statement = Σ ledger rows ⇒ balance integrity). */
export async function createEntitlementsForOrder(orderId: string, seeds: EntitlementSeed[], meta: RequestMeta): Promise<number> {
  let created = 0;
  await db.$transaction(async (tx) => {
    for (const seed of seeds) {
      const existing = await tx.producerEntitlement.findUnique({ where: { orderItemId: seed.orderItemId } });
      if (existing) continue;
      if (!seed.producerId) continue;
      const policy = await resolvePolicyForProduct(seed.productId);
      const amount = Math.floor((seed.basisAmountToman * policy.producerPercent) / 100);
      const entitlement = await tx.producerEntitlement.create({
        data: {
          producerId: seed.producerId,
          orderId: seed.orderId,
          orderItemId: seed.orderItemId,
          productId: seed.productId,
          quantity: seed.quantity,
          basisAmountToman: seed.basisAmountToman,
          percentSnapshotJson: policy.linesJson,
          policyId: policy.id,
          policyVersion: policy.version,
          amountToman: amount,
          status: "pending",
        },
      });
      await tx.producerLedgerEntry.create({
        data: {
          producerId: seed.producerId,
          entryType: "earning",
          amountToman: amount,
          entitlementId: entitlement.id,
          description: `درآمد فروش (${policy.policyNo} v${policy.version} — ${policy.producerPercent}٪ از ${seed.basisAmountToman.toLocaleString("en-US")} تومان)`,
          refType: "Order",
          refId: orderId,
        },
      });
      await tx.producerEntitlementEvent.create({
        data: { entitlementId: entitlement.id, fromStatus: null, toStatus: "pending", note: "ثبت خودکار پس از تأیید پرداخت", actorUserId: null },
      });
      created++;
    }
  });
  void meta;
  return created;
}

// ---------------------------------------------------------------------------
// Entitlement transitions (finance approvals — SoD enforced by permissions)
// ---------------------------------------------------------------------------
export async function transitionEntitlement(id: string, to: string, note: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const ent = await db.producerEntitlement.findUnique({ where: { id }, include: { producer: true, order: true } });
  if (!ent) throw errors.notFound("Entitlement not found");
  if (!ENTITLEMENT_STATUSES.includes(to as never)) throw errors.validation("Unknown target status");
  const allowed: Record<string, string[]> = {
    pending: ["approved", "reversed", "adjusted"],
    approved: ["payable", "reversed", "adjusted"],
    payable: ["paid", "reversed", "adjusted"],
    paid: [],
    reversed: [],
    adjusted: ["payable"],
  };
  if (!allowed[ent.status]?.includes(to)) {
    throw errors.business(`Transition ${ent.status} → ${to} is not allowed`, `گذار وضعیت از «${ent.status}» به «${to}» مجاز نیست.`);
  }
  // Return-window guard before payable: no open returns on the order.
  if (to === "payable") {
    const openReturns = await db.returnRequest.count({ where: { orderId: ent.orderId, status: { in: ["requested", "approved", "received"] } } });
    if (openReturns > 0) {
      throw errors.business("Order has open returns; earnings stay blocked", "مرجوعی بازی برای این سفارش وجود دارد؛ درآمد قابل پرداخت نمی‌شود.");
    }
  }
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.producerEntitlement.update({
      where: { id },
      data: { status: to },
    });
    await tx.producerEntitlementEvent.create({
      data: { entitlementId: id, fromStatus: ent.status, toStatus: to, note, actorUserId: actor.userId },
    });
    return row;
  });
  await audit({ actorUserId: actor.userId, action: "revenue.entitlement_transition", entityType: "ProducerEntitlement", entityId: id, before: { status: ent.status }, after: { status: to, note }, requestId: meta.requestId, ip: meta.ip });
  if (to === "payable" && ent.producer.userId) {
    await dispatchNotification({
      kind: "payout_approved",
      userId: ent.producer.userId,
      titleFa: "درآمد شما قابل پرداخت شد",
      bodyFa: `درآمد سفارش ${ent.order.orderNo} به مبلغ ${ent.amountToman.toLocaleString("en-US")} تومان قابل پرداخت است.`,
      link: "/account/producer",
      relatedType: "ProducerEntitlement",
      relatedId: id,
    });
  }
  return updated;
}

/** Reverse an entitlement after a refund (negative ledger entry; immutable). */
export async function reverseEntitlementForOrderItem(orderItemId: string, reason: string, refType: string, refId: string, actorUserId: string | null): Promise<void> {
  const ent = await db.producerEntitlement.findUnique({ where: { orderItemId } });
  if (!ent || ["reversed", "paid"].includes(ent.status)) {
    if (ent?.status === "paid") {
      // Paid entitlements are clawed back via a negative `adjustment` entry.
      await db.producerLedgerEntry.create({
        data: { producerId: ent.producerId, entryType: "adjustment", amountToman: -ent.amountToman, entitlementId: ent.id, description: `برگشت درآمد پرداخت‌شده — ${reason}`, refType, refId, actorUserId },
      });
      await db.producerEntitlement.update({ where: { id: ent.id }, data: { status: "adjusted", reversedAmountToman: ent.amountToman } });
      await db.producerEntitlementEvent.create({ data: { entitlementId: ent.id, fromStatus: "paid", toStatus: "adjusted", note: reason, actorUserId } });
    }
    return;
  }
  await db.producerLedgerEntry.create({
    data: { producerId: ent.producerId, entryType: "reversal", amountToman: -ent.amountToman, entitlementId: ent.id, description: `ابطال درآمد — ${reason}`, refType, refId, actorUserId },
  });
  await db.producerEntitlement.update({ where: { id: ent.id }, data: { status: "reversed", reversedAmountToman: ent.amountToman } });
  await db.producerEntitlementEvent.create({ data: { entitlementId: ent.id, fromStatus: ent.status, toStatus: "reversed", note: reason, actorUserId } });
}

// ---------------------------------------------------------------------------
// Payout batches (create → approve SoD → pay)
// ---------------------------------------------------------------------------
export async function createPayout(
  input: { producerId: string; entitlementIds: string[]; method?: string; note?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (input.entitlementIds.length === 0) throw errors.validationFa("Select at least one earning", "حداقل یک درآمد انتخاب کنید.");
  const producer = await db.producer.findUnique({ where: { id: input.producerId } });
  if (!producer || producer.deletedAt) throw errors.notFound("Producer not found");
  const entitlements = await db.producerEntitlement.findMany({ where: { id: { in: input.entitlementIds }, producerId: input.producerId } });
  if (entitlements.length !== input.entitlementIds.length) throw errors.validation("Entitlements do not all belong to this producer");
  const notPayable = entitlements.filter((e) => e.status !== "payable");
  if (notPayable.length > 0) {
    throw errors.business("Only payable earnings can be included in a payout", "فقط درآمدهای «قابل پرداخت» در تسویه قابل انتخاب هستند.");
  }
  const amount = entitlements.reduce((s, e) => s + (e.amountToman - e.reversedAmountToman), 0);
  if (amount <= 0) throw errors.business("Payout amount must be positive", "مبلغ تسویه باید مثبت باشد.");
  const payout = await db.producerPayout.create({
    data: {
      payoutNo: await nextPayoutNo(),
      producerId: input.producerId,
      amountToman: amount,
      method: input.method ?? "bank_transfer",
      entitlementIdsJson: JSON.stringify(input.entitlementIds),
      note: input.note,
      requestedById: actor.userId,
      status: "pending_approval",
    },
  });
  await audit({ actorUserId: actor.userId, action: "revenue.payout_created", entityType: "ProducerPayout", entityId: payout.id, after: { payoutNo: payout.payoutNo, amountToman: amount, count: entitlements.length }, requestId: meta.requestId, ip: meta.ip });
  return payout;
}

export async function approvePayout(id: string, actor: { userId: string }, meta: RequestMeta) {
  const payout = await db.producerPayout.findUnique({ where: { id } });
  if (!payout) throw errors.notFound("Payout not found");
  if (payout.status !== "pending_approval") throw errors.business("Payout is not awaiting approval", "این تسویه در انتظار تأیید نیست.");
  if (payout.requestedById === actor.userId) {
    throw errors.business("SoD: the creator cannot approve the payout", "تفکیک وظایف: ایجادکنندهٔ تسویه نمی‌تواند آن را تأیید کند.");
  }
  const updated = await db.producerPayout.update({ where: { id }, data: { status: "approved", approvedById: actor.userId, approvedAt: new Date() } });
  await audit({ actorUserId: actor.userId, action: "revenue.payout_approved", entityType: "ProducerPayout", entityId: id, before: { status: payout.status }, after: { status: "approved" }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function payPayout(id: string, reference: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const payout = await db.producerPayout.findUnique({ where: { id }, include: { producer: true } });
  if (!payout) throw errors.notFound("Payout not found");
  if (payout.status !== "approved") throw errors.business("Payout must be approved before payment", "تسویه باید ابتدا تأیید شود.");
  const entitlementIds = JSON.parse(payout.entitlementIdsJson) as string[];
  const result = await db.$transaction(async (tx) => {
    const updated = await tx.producerPayout.update({
      where: { id },
      data: { status: "paid", paidById: actor.userId, paidAt: new Date(), reference: reference ?? null },
    });
    // Ledger entry + entitlements flip to paid — never an overwrite of balances.
    await tx.producerLedgerEntry.create({
      data: {
        producerId: payout.producerId,
        entryType: "payout",
        amountToman: -payout.amountToman,
        payoutId: payout.id,
        description: `تسویه ${payout.payoutNo}${reference ? ` — شماره پیگیری ${reference}` : ""}`,
        refType: "ProducerPayout",
        refId: payout.id,
        actorUserId: actor.userId,
      },
    });
    for (const entId of entitlementIds) {
      await tx.producerEntitlement.update({ where: { id: entId }, data: { status: "paid" } });
      await tx.producerEntitlementEvent.create({
        data: { entitlementId: entId, fromStatus: "payable", toStatus: "paid", note: `تسویه ${payout.payoutNo}`, actorUserId: actor.userId },
      });
    }
    return updated;
  });
  await audit({ actorUserId: actor.userId, action: "revenue.payout_paid", entityType: "ProducerPayout", entityId: id, after: { payoutNo: payout.payoutNo, amountToman: payout.amountToman, reference }, requestId: meta.requestId, ip: meta.ip });
  if (payout.producer.userId) {
    await dispatchNotification({
      kind: "payout_paid",
      userId: payout.producer.userId,
      titleFa: "تسویه درآمد انجام شد",
      bodyFa: `تسویه ${payout.payoutNo} به مبلغ ${payout.amountToman.toLocaleString("en-US")} تومان پرداخت شد.`,
      link: "/account/producer",
      relatedType: "ProducerPayout",
      relatedId: id,
    });
  }
  // Stage 5 bridge: best-effort double-entry posting (producer payable ← bank).
  const { tryPost, postProducerPayout } = await import("@/modules/finance/posting.service");
  await tryPost(() => postProducerPayout(id, meta, actor.userId), `Payout:${id}`);
  return result;
}

export async function cancelPayout(id: string, reason: string, actor: { userId: string }, meta: RequestMeta) {
  const payout = await db.producerPayout.findUnique({ where: { id } });
  if (!payout) throw errors.notFound("Payout not found");
  if (!["pending_approval", "approved"].includes(payout.status)) {
    throw errors.business("Only pending/approved payouts can be cancelled", "فقط تسویه‌های در انتظار یا تأییدشده قابل لغو هستند.");
  }
  const updated = await db.producerPayout.update({ where: { id }, data: { status: "cancelled", cancelledReason: reason } });
  await audit({ actorUserId: actor.userId, action: "revenue.payout_cancelled", entityType: "ProducerPayout", entityId: id, after: { reason }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

// ---------------------------------------------------------------------------
// Statements & read models
// ---------------------------------------------------------------------------
export async function producerStatement(producerId: string) {
  const entries = await db.producerLedgerEntry.findMany({ where: { producerId }, orderBy: { createdAt: "asc" } });
  const sumBy = (t: string) => entries.filter((e) => e.entryType === t).reduce((s, e) => s + e.amountToman, 0);
  const entitlements = await db.producerEntitlement.findMany({
    where: { producerId },
    orderBy: { createdAt: "desc" },
    include: { order: { select: { orderNo: true } }, product: { select: { nameFa: true, sku: true } } },
  });
  const payouts = await db.producerPayout.findMany({ where: { producerId }, orderBy: { createdAt: "desc" } });
  return {
    pending: sumBy("earning") - sumBy("reversal") - payouts.filter((p) => ["paid", "approved"].includes(p.status)).reduce((s, p) => s + p.amountToman, 0),
    approved: entitlements.filter((e) => e.status === "approved").reduce((s, e) => s + e.amountToman, 0),
    payable: entitlements.filter((e) => e.status === "payable").reduce((s, e) => s + (e.amountToman - e.reversedAmountToman), 0),
    paid: payouts.filter((p) => p.status === "paid").reduce((s, p) => s + p.amountToman, 0),
    adjustments: sumBy("adjustment"),
    lifetimeEarned: sumBy("earning"),
    ledgerEntries: entries.slice(-100).reverse(),
    entitlements,
    payouts,
  };
}

export async function listEntitlements(params: { producerId?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    ...(params.producerId ? { producerId: params.producerId } : {}),
    ...(params.status ? { status: params.status } : {}),
  };
  const [rows, total] = await Promise.all([
    db.producerEntitlement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        producer: { include: { person: { select: { firstName: true, lastName: true } } } },
        order: { select: { orderNo: true } },
        product: { select: { nameFa: true, sku: true } },
      },
    }),
    db.producerEntitlement.count({ where }),
  ]);
  return { rows, total };
}

export async function listPayouts(params: { producerId?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    ...(params.producerId ? { producerId: params.producerId } : {}),
    ...(params.status ? { status: params.status } : {}),
  };
  const [rows, total] = await Promise.all([
    db.producerPayout.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { producer: { include: { person: { select: { firstName: true, lastName: true } } } } },
    }),
    db.producerPayout.count({ where }),
  ]);
  return { rows, total };
}
