/**
 * Order management (owner STAGE 4 §6–7, D-020).
 *
 * HARD RULES (mirroring the donation pipeline):
 *  - Prices, availability and shipping costs are computed SERVER-SIDE from the
 *    catalog — the client cart is only a suggestion.
 *  - An order becomes `paid` ONLY through the verified gateway callback; the
 *    frontend success message is never proof of payment.
 *  - Checkout reserves stock atomically (oversell protection); reservations
 *    release on cancel/expiry and convert to sale movements at fulfillment.
 *  - The 12-state lifecycle has a fixed transition map + full history.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { randomUUID } from "node:crypto";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextOrderNo, nextReturnNo, nextInvoiceNo } from "@/modules/codes";
import {
  SANDBOX_GATEWAY, TRANSACTION_TTL_MS, newAuthority, gatewayEnabled, paymentPageUrl,
} from "@/modules/donations/gateway";
import { shippingCostFor } from "./shipping.service";
import { reserveStockInTx, releaseReservationsInTx, consumeReservationsInTx, sweepExpiredReservations, returnStockInTx } from "./inventory.service";
import { createEntitlementsForOrder, reverseEntitlementForOrderItem } from "./revenue.service";
import { dispatchNotification, notifyRoleUsers } from "./notify.service";
import { ORDER_STATUSES, ORDER_WORKFLOW } from "./validators";

const PHONE_RE = /^09\d{9}$/;
export const MAX_QTY_PER_LINE = 99;

// ---------------------------------------------------------------------------
// Checkout (public site integration — §6)
// ---------------------------------------------------------------------------
export interface CheckoutItemInput { productId: string; variantId?: string; quantity: number }
export interface CheckoutInput {
  items: CheckoutItemInput[];
  shippingMethodCode: string;
  contactName: string;
  contactPhone: string;
  province: string;
  city: string;
  postalCode?: string;
  addressLine: string;
  customerNote?: string;
  guest?: { email?: string };
}

interface PricedLine {
  productId: string;
  variantId: string | null;
  nameSnapshot: string;
  skuSnapshot: string;
  unitPriceToman: number;
  quantity: number;
  lineTotalToman: number;
  producerId: string | null;
  weightGrams: number;
  inventoryItemId: string | null;
}

/** Server-side repricing + availability (never trust the client cart). */
export async function priceCheckoutLines(items: CheckoutItemInput[]): Promise<PricedLine[]> {
  if (!Array.isArray(items) || items.length === 0) {
    throw errors.validationFa("Cart is empty", "سبد خرید خالی است.");
  }
  if (items.length > 50) throw errors.validationFa("Too many lines", "تعداد اقلام بیش از حد مجاز است.");
  // Merge duplicate lines.
  const merged = new Map<string, CheckoutItemInput>();
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QTY_PER_LINE) {
      throw errors.validationFa("Quantity must be 1..99", "تعداد هر قلم باید بین ۱ تا ۹۹ باشد.");
    }
    const key = `${item.productId}::${item.variantId ?? ""}`;
    merged.set(key, { ...item, quantity: (merged.get(key)?.quantity ?? 0) + item.quantity });
  }
  const lines: PricedLine[] = [];
  // S7-P3: fetch all products (+variants) in ONE query — the per-line findUnique
  // was an N+1 with up to 50 round-trips per checkout.
  const mergedItems = [...merged.values()];
  const products = await db.product.findMany({
    where: { id: { in: mergedItems.map((i) => i.productId) } },
    include: { variants: { where: { isActive: true } } },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));
  const inventoryItemIds = new Set(
    products.filter((p) => p.trackInventory).map((p) => p.id),
  );
  const invItems = inventoryItemIds.size
    ? await db.inventoryItem.findMany({
        where: { productId: { in: [...inventoryItemIds] }, kind: "finished_good", deletedAt: null, isActive: true },
        select: { id: true, productId: true },
      })
    : [];
  const invMap = new Map(invItems.map((i) => [i.productId, i.id]));
  for (const item of mergedItems) {
    const product = productMap.get(item.productId);
    if (!product || product.deletedAt || product.status !== "published") {
      throw errors.business("A product in your cart is no longer available", "یکی از محصولات سبد شما دیگر قابل خرید نیست.");
    }
    let unit = product.priceToman;
    let variantId: string | null = null;
    if (item.variantId) {
      const variant = product.variants.find((v) => v.id === item.variantId);
      if (!variant) throw errors.validationFa("Unknown product variant", " variant انتخاب‌شده معتبر نیست.");
      unit += variant.priceDeltaToman;
      variantId = variant.id;
    }
    // Bulk pricing: best tier whose minQty <= quantity (server-side only).
    if (product.bulkPricingJson) {
      try {
        const tiers = JSON.parse(product.bulkPricingJson) as Array<{ minQty: number; unitPriceToman: number }>;
        const applicable = tiers.filter((t) => item.quantity >= t.minQty).sort((a, b) => b.minQty - a.minQty)[0];
        if (applicable) unit = Math.min(unit, applicable.unitPriceToman);
      } catch { /* malformed tiers ignored */ }
    }
    let inventoryItemId: string | null = null;
    if (product.trackInventory) {
      inventoryItemId = invMap.get(product.id) ?? null;
      if (!inventoryItemId) throw errors.business("Product stock is not configured yet", "موجودی این محصول هنوز پیکربندی نشده است.");
    }
    lines.push({
      productId: product.id,
      variantId,
      nameSnapshot: product.nameFa,
      skuSnapshot: product.sku,
      unitPriceToman: unit,
      quantity: item.quantity,
      lineTotalToman: unit * item.quantity,
      producerId: product.producerId,
      weightGrams: product.weightGrams ?? 0,
      inventoryItemId,
    });
  }
  return lines;
}

export async function checkout(
  input: CheckoutInput,
  identity: { userId: string | null; personId?: string | null },
  idempotencyKey: string | null,
  meta: RequestMeta,
): Promise<{ orderNo: string; orderId: string; totalToman: number; authority: string; paymentUrl: string; replay: boolean }> {
  if (!(await gatewayEnabled())) {
    throw errors.business("Online payments are temporarily disabled", "پرداخت اینترنتی موقتاً غیرفعال است.");
  }
  // Idempotent replay returns the original intent untouched (API_SPEC §7).
  if (idempotencyKey) {
    const existing = await db.paymentTransaction.findFirst({
      where: { idempotencyKey, subjectType: "order" },
      include: { order: { select: { orderNo: true, id: true, status: true } } },
    });
    if (existing && existing.order) {
      return {
        orderNo: existing.order.orderNo,
        orderId: existing.order.id,
        totalToman: existing.amountToman,
        authority: existing.authority,
        paymentUrl: paymentPageUrl(existing.authority),
        replay: existing.order.status === "pending_payment",
      };
    }
  }

  await sweepExpiredReservations().catch(() => 0);

  const lines = await priceCheckoutLines(input.items);
  const method = await db.shippingMethod.findUnique({ where: { code: input.shippingMethodCode } });
  if (!method || !method.isActive) throw errors.validationFa("Unknown shipping method", "روش ارسال نامعتبر است.");
  const phone = input.contactPhone.replace(/[\s-]/g, "");
  if (!PHONE_RE.test(phone)) throw errors.validationFa("Contact phone must be a valid Iranian mobile", "شماره موبایل معتبر وارد کنید.");
  if (!input.contactName.trim()) throw errors.validationFa("Contact name is required", "نام گیرنده لازم است.");
  if (!input.province.trim() || !input.city.trim() || !input.addressLine.trim()) {
    throw errors.validationFa("Address fields are required", "تکمیل آدرس (استان، شهر، نشانی) لازم است.");
  }

  const itemsTotal = lines.reduce((s, l) => s + l.lineTotalToman, 0);
  const weight = lines.reduce((s, l) => s + l.weightGrams * l.quantity, 0);
  const shippingCost = shippingCostFor(method, itemsTotal, weight);
  const total = itemsTotal + shippingCost;

  // Resolve/created registry person (customer relation).
  let personId = identity.personId ?? null;
  if (!personId && identity.userId) {
    const user = await db.user.findUnique({ where: { id: identity.userId }, select: { personId: true } });
    personId = user?.personId ?? null;
  }
  if (!personId) {
    let person = await db.person.findUnique({ where: { phone } });
    if (!person) {
      const [firstName, ...rest] = input.contactName.trim().split(/\s+/);
      person = await db.person.create({
        data: {
          firstName: firstName || "مشتری",
          lastName: rest.join(" ") || "—",
          phone,
          email: input.guest?.email ?? null,
          preferredChannel: "sms",
          verificationStatus: "unverified",
          registrationSource: "public_portal",
          dedupKey: `shop-guest:${randomUUID()}`,
          relations: { create: [{ kind: "customer" }] },
        },
      });
    }
    personId = person.id;
  }

  const orderNo = await nextOrderNo();
  const authority = newAuthority();

  const order = await db.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        orderNo,
        userId: identity.userId,
        personId,
        status: "pending_payment",
        contactName: input.contactName.trim(),
        contactPhone: phone,
        province: input.province.trim(),
        city: input.city.trim(),
        postalCode: input.postalCode?.trim() || null,
        addressLine: input.addressLine.trim(),
        shippingMethodId: method.id,
        shippingCostToman: shippingCost,
        itemsTotalToman: itemsTotal,
        totalToman: total,
        channel: "public_site",
        customerNote: input.customerNote,
        items: {
          create: lines.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            nameSnapshot: l.nameSnapshot,
            skuSnapshot: l.skuSnapshot,
            unitPriceToman: l.unitPriceToman,
            quantity: l.quantity,
            lineTotalToman: l.lineTotalToman,
            producerId: l.producerId,
          })),
        },
        history: { create: { fromStatus: null, toStatus: "pending_payment", note: "ثبت سفارش در انتظار پرداخت" } },
      },
      include: { items: true },
    });
    // Reserve stock atomically — checkout fails loudly on oversell.
    const reservations = created.items
      .map((item) => {
        const line = lines.find((l) => l.skuSnapshot === item.skuSnapshot);
        return line?.inventoryItemId ? { itemId: line.inventoryItemId, warehouseId: "" as string, quantity: item.quantity } : null;
      })
      .filter((x): x is { itemId: string; warehouseId: string; quantity: number } => !!x);
    if (reservations.length > 0) {
      const warehouse = await tx.warehouse.findFirst({ where: { isActive: true, deletedAt: null }, orderBy: { createdAt: "asc" } });
      if (!warehouse) throw errors.business("No active warehouse", "انبار فعالی یافت نشد.");
      await reserveStockInTx(tx, created.id, reservations.map((r) => ({ ...r, warehouseId: warehouse.id })), identity.userId);
    }
    await tx.paymentTransaction.create({
      data: {
        subjectType: "order",
        orderId: created.id,
        gateway: SANDBOX_GATEWAY,
        authority,
        idempotencyKey: idempotencyKey || `auto-${randomUUID()}`,
        amountToman: total,
        status: "initiated",
        expiresAt: new Date(Date.now() + TRANSACTION_TTL_MS),
      },
    });
    return created;
  });

  await audit({
    actorUserId: identity.userId ?? null,
    action: "order.checkout",
    entityType: "Order",
    entityId: order.id,
    after: { orderNo, totalToman: total, items: lines.length, shippingMethod: method.code },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { orderNo, orderId: order.id, totalToman: total, authority, paymentUrl: paymentPageUrl(authority), replay: false };
}

// ---------------------------------------------------------------------------
// Payment settlement hooks (dispatched from the donation verification path)
// ---------------------------------------------------------------------------
export async function onOrderPaymentSettled(
  txRow: { id: string; orderId: string | null; referenceNo: string | null; gateway: string },
  success: boolean,
  meta: RequestMeta,
): Promise<void> {
  if (!txRow.orderId) return;
  const order = await db.order.findUnique({ where: { id: txRow.orderId }, include: { items: true } });
  if (!order) return;

  if (!success) {
    await db.$transaction(async (tx) => {
      await tx.order.update({ where: { id: order.id }, data: { status: "cancelled", cancelledAt: new Date(), cancelReason: "payment_failed" } });
      await tx.orderStatusHistory.create({ data: { orderId: order.id, fromStatus: order.status, toStatus: "cancelled", note: "پرداخت ناموفق", actorUserId: null } });
      await releaseReservationsInTx(tx, order.id);
    });
    await audit({ action: "order.payment_failed", entityType: "Order", entityId: order.id, success: false, after: { orderNo: order.orderNo, referenceNo: txRow.referenceNo }, requestId: meta.requestId, ip: meta.ip });
    if (order.userId) {
      await dispatchNotification({
        kind: "order_failed",
        userId: order.userId,
        titleFa: "پرداخت سفارش ناموفق بود",
        bodyFa: `پرداخت سفارش ${order.orderNo} ناموفق بود؛ رزرو کالا آزاد شد.`,
        link: "/account/orders",
        relatedType: "Order",
        relatedId: order.id,
      });
    }
    return;
  }

  if (order.status !== "pending_payment") return; // idempotency guard
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: order.id }, data: { status: "paid", paidAt: new Date() } });
    await tx.orderStatusHistory.create({ data: { orderId: order.id, fromStatus: "pending_payment", toStatus: "paid", note: `پرداخت تأیید شد — کد پیگیری ${txRow.referenceNo ?? "—"}`, actorUserId: null } });
    // Auto invoice (§6).
    await tx.orderInvoice.create({
      data: { invoiceNo: await nextInvoiceNo(), orderId: order.id, totalToman: order.totalToman },
    });
  });

  // Producer entitlements — only after VERIFIED payment (§5 eligibility).
  const seeds = order.items
    .filter((i) => i.producerId && i.productId)
    .map((i) => ({
      producerId: i.producerId!,
      orderId: order.id,
      orderItemId: i.id,
      productId: i.productId!,
      quantity: i.quantity,
      basisAmountToman: i.lineTotalToman,
    }));
  if (seeds.length > 0) {
    await createEntitlementsForOrder(order.id, seeds, meta);
  }

  // Stage 5 bridge: best-effort double-entry postings (revenue + producer
  // accrual). Failures never break the payment flow — the finance sync
  // console back-fills idempotently.
  const { tryPost, postOrderRevenue, postProducerAccrual } = await import("@/modules/finance/posting.service");
  await tryPost(() => postOrderRevenue(order.id, meta), `Order:${order.id}`);
  await tryPost(() => postProducerAccrual(order.id, meta), `Order-accrual:${order.id}`);

  await audit({
    action: "order.paid",
    entityType: "Order",
    entityId: order.id,
    after: { orderNo: order.orderNo, totalToman: order.totalToman, referenceNo: txRow.referenceNo, gateway: txRow.gateway },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  if (order.userId) {
    await dispatchNotification({
      kind: "order_paid",
      userId: order.userId,
      titleFa: "پرداخت سفارش تأیید شد",
      bodyFa: `پرداخت سفارش ${order.orderNo} به مبلغ ${order.totalToman.toLocaleString("en-US")} تومان تأیید شد و وارد مرحلهٔ پردازش می‌شود.`,
      link: "/account/orders",
      relatedType: "Order",
      relatedId: order.id,
    });
  }
  await notifyRoleUsers(["STORE_MANAGER", "ORDER_FULFILLMENT_OFFICER"], "سفارش جدید پرداخت‌شده", `سفارش ${order.orderNo} پرداخت شد و آمادهٔ پردازش است.`, "/office/orders");
}

// ---------------------------------------------------------------------------
// Lifecycle transitions (§7) — validated + full history
// ---------------------------------------------------------------------------
export interface OrderActor { userId: string | null; system?: boolean }

export async function transitionOrder(id: string, to: string, note: string | undefined, actor: OrderActor, meta: RequestMeta) {
  const order = await db.order.findUnique({ where: { id }, include: { items: true } });
  if (!order || order.deletedAt) throw errors.notFound("Order not found");
  if (!ORDER_STATUSES.includes(to as never)) throw errors.validation("Unknown target status");
  const allowed = (ORDER_WORKFLOW as Record<string, readonly string[]>)[order.status] ?? [];
  if (!allowed.includes(to)) {
    throw errors.business(`Transition ${order.status} → ${to} is not allowed`, `گذار وضعیت سفارش از «${order.status}» به «${to}» مجاز نیست.`);
  }

  if (to === "cancelled") {
    await db.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { status: "cancelled", cancelledAt: new Date(), cancelReason: note ?? "office_cancel" } });
      await tx.orderStatusHistory.create({ data: { orderId: id, fromStatus: order.status, toStatus: "cancelled", note, actorUserId: actor.userId } });
      await releaseReservationsInTx(tx, id);
    });
  } else if (to === "shipped") {
    // Fulfillment: consume reservations into sale movements (stock leaves).
    await db.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { status: "shipped" } });
      await tx.orderStatusHistory.create({ data: { orderId: id, fromStatus: order.status, toStatus: "shipped", note, actorUserId: actor.userId } });
      await consumeReservationsInTx(tx, id, actor.userId);
      await tx.orderItem.updateMany({ where: { orderId: id, fulfillStatus: { in: ["pending", "processing"] } }, data: { fulfillStatus: "shipped" } });
    });
  } else if (to === "delivered") {
    await db.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { status: "delivered" } });
      await tx.orderStatusHistory.create({ data: { orderId: id, fromStatus: order.status, toStatus: "delivered", note, actorUserId: actor.userId } });
      await tx.orderItem.updateMany({ where: { orderId: id, fulfillStatus: "shipped" }, data: { fulfillStatus: "delivered" } });
    });
  } else if (to === "completed") {
    await db.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { status: "completed", completedAt: new Date() } });
      await tx.orderStatusHistory.create({ data: { orderId: id, fromStatus: order.status, toStatus: "completed", note, actorUserId: actor.userId } });
    });
  } else {
    await db.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { status: to } });
      await tx.orderStatusHistory.create({ data: { orderId: id, fromStatus: order.status, toStatus: to, note, actorUserId: actor.userId } });
    });
  }

  await audit({
    actorUserId: actor.userId, action: "order.status_changed", entityType: "Order", entityId: id,
    before: { status: order.status }, after: { status: to, note }, requestId: meta.requestId, ip: meta.ip,
  });
  if (order.userId && ["processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed", "cancelled"].includes(to)) {
    const labels: Record<string, string> = {
      processing: "در حال پردازش", preparing: "در حال آماده‌سازی", ready_to_ship: "آمادهٔ ارسال",
      shipped: "ارسال شد", delivered: "تحویل شد", completed: "تکمیل شد", cancelled: "لغو شد",
    };
    await dispatchNotification({
      kind: to === "cancelled" ? "order_cancelled" : "order_status_changed",
      userId: order.userId,
      titleFa: `وضعیت سفارش ${order.orderNo}`,
      bodyFa: `سفارش شما ${labels[to] ?? to}.`,
      link: "/account/orders",
      relatedType: "Order",
      relatedId: id,
    });
  }
  return db.order.findUnique({ where: { id }, include: { items: true, history: { orderBy: { createdAt: "asc" } } } });
}

// ---------------------------------------------------------------------------
// Returns & refunds (§6/§7)
// ---------------------------------------------------------------------------
export interface ReturnLineInput { orderItemId: string; quantity: number }

export async function requestReturn(
  orderId: string,
  input: { lines: ReturnLineInput[]; reason: string },
  requestedByUserId: string | null,
  meta: RequestMeta,
) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order || order.deletedAt) throw errors.notFound("Order not found");
  if (!["delivered", "completed", "shipped"].includes(order.status)) {
    throw errors.business("Only delivered orders can be returned", "فقط سفارش‌های تحویل‌شده قابل مرجوع شدن هستند.");
  }
  const returnWindowDays = await (async () => {
    const row = await db.systemSetting.findUnique({ where: { key: "shop.return_window_days" } });
    return row ? Number(JSON.parse(row.valueJson)) || 0 : 0;
  })();
  if (order.paidAt && returnWindowDays > 0) {
    const deadline = new Date(order.paidAt.getTime() + returnWindowDays * 86_400_000);
    if (new Date() > deadline) {
      throw errors.business("Return window has passed", "مهلت مرجوعی این سفارش به پایان رسیده است.");
    }
  }
  let refundAmount = 0;
  const validated: Array<{ orderItemId: string; quantity: number }> = [];
  for (const line of input.lines) {
    const item = order.items.find((i) => i.id === line.orderItemId);
    if (!item) throw errors.validation("Unknown order item");
    const returnable = item.quantity - item.returnedQty;
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > returnable) {
      throw errors.validationFa(`Return quantity for ${item.nameSnapshot} exceeds the returnable amount`, `تعداد مرجوعی برای «${item.nameSnapshot}» بیشتر از حد مجاز است.`);
    }
    refundAmount += item.unitPriceToman * line.quantity;
    validated.push({ orderItemId: item.id, quantity: line.quantity });
  }
  const ret = await db.returnRequest.create({
    data: {
      returnNo: await nextReturnNo(),
      orderId,
      reason: input.reason,
      status: "requested",
      linesJson: JSON.stringify(validated),
      refundAmountToman: refundAmount,
      requestedByUserId,
    },
  });
  await db.order.update({ where: { id: orderId }, data: { status: "return_requested" } });
  await db.orderStatusHistory.create({ data: { orderId, fromStatus: order.status, toStatus: "return_requested", note: `درخواست مرجوعی ${ret.returnNo}`, actorUserId: requestedByUserId } });
  await audit({ actorUserId: requestedByUserId, action: "order.return_requested", entityType: "ReturnRequest", entityId: ret.id, after: { returnNo: ret.returnNo, refundAmountToman: refundAmount }, requestId: meta.requestId, ip: meta.ip });
  await notifyRoleUsers(["STORE_MANAGER", "ORDER_FULFILLMENT_OFFICER"], "درخواست مرجوعی جدید", `سفارش ${order.orderNo} درخواست مرجوعی ثبت کرد (${ret.returnNo}).`, "/office/shipments");
  return ret;
}

export async function actionReturn(id: string, action: "approve" | "reject" | "receive" | "refund", input: { note?: string; gatewayReference?: string }, actor: { userId: string }, meta: RequestMeta) {
  const ret = await db.returnRequest.findUnique({ where: { id }, include: { order: { include: { items: true } } } });
  if (!ret) throw errors.notFound("Return request not found");
  const flow: Record<string, { next: string; from: string[] }> = {
    approve: { next: "approved", from: ["requested"] },
    reject: { next: "rejected", from: ["requested"] },
    receive: { next: "received", from: ["approved"] },
    refund: { next: "refunded", from: ["received"] },
  };
  const step = flow[action];
  if (!step || !step.from.includes(ret.status)) {
    throw errors.business(`Return in status ${ret.status} cannot be ${action}d`, `درخواست مرجوعی در وضعیت «${ret.status}» قابل انجام این عملیات نیست.`);
  }

  if (action === "reject") {
    const updated = await db.$transaction(async (tx) => {
      const row = await tx.returnRequest.update({ where: { id }, data: { status: "rejected", rejectedReason: input.note, handledById: actor.userId } });
      await tx.order.update({ where: { id: ret.orderId }, data: { status: "delivered" } });
      await tx.orderStatusHistory.create({ data: { orderId: ret.orderId, fromStatus: "return_requested", toStatus: "delivered", note: `مرجوعی رد شد — ${ret.returnNo}`, actorUserId: actor.userId } });
      return row;
    });
    await audit({ actorUserId: actor.userId, action: "order.return_rejected", entityType: "ReturnRequest", entityId: id, after: { note: input.note }, requestId: meta.requestId, ip: meta.ip });
    return updated;
  }

  if (action === "approve") {
    const updated = await db.returnRequest.update({ where: { id }, data: { status: "approved", handledById: actor.userId, approvedAt: new Date() } });
    await audit({ actorUserId: actor.userId, action: "order.return_approved", entityType: "ReturnRequest", entityId: id, requestId: meta.requestId, ip: meta.ip });
    return updated;
  }

  if (action === "receive") {
    const updated = await db.$transaction(async (tx) => {
      const row = await tx.returnRequest.update({ where: { id }, data: { status: "received", receivedAt: new Date(), handledById: actor.userId } });
      // Goods are back in stock (sale_return movements) + items marked returned.
      const lines = JSON.parse(ret.linesJson) as Array<{ orderItemId: string; quantity: number }>;
      for (const line of lines) {
        const item = ret.order.items.find((i) => i.id === line.orderItemId);
        if (!item) continue;
        await tx.orderItem.update({ where: { id: item.id }, data: { returnedQty: { increment: line.quantity }, fulfillStatus: "returned" } });
        if (item.productId) {
          const invItem = await tx.inventoryItem.findFirst({ where: { productId: item.productId, kind: "finished_good", deletedAt: null } });
          if (invItem) {
            const warehouse = await tx.warehouse.findFirst({ where: { isActive: true, deletedAt: null }, orderBy: { createdAt: "asc" } });
            if (warehouse) {
              await returnStockInTx(tx, { itemId: invItem.id, warehouseId: warehouse.id, quantity: line.quantity, refType: "ReturnRequest", refId: ret.id, actorUserId: actor.userId });
            }
          }
        }
      }
      await tx.order.update({ where: { id: ret.orderId }, data: { status: "returned" } });
      await tx.orderStatusHistory.create({ data: { orderId: ret.orderId, fromStatus: "return_requested", toStatus: "returned", note: `کالای مرجوعی دریافت شد — ${ret.returnNo}`, actorUserId: actor.userId } });
      return row;
    });
    await audit({ actorUserId: actor.userId, action: "order.return_received", entityType: "ReturnRequest", entityId: id, requestId: meta.requestId, ip: meta.ip });
    return updated;
  }

  // refund — reverses producer entitlements (ledger-safe) and marks the order refunded.
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.returnRequest.update({ where: { id }, data: { status: "refunded", refundedAt: new Date(), gatewayReference: input.gatewayReference ?? `MANUAL-${Date.now().toString(36).toUpperCase()}`, handledById: actor.userId } });
    await tx.order.update({ where: { id: ret.orderId }, data: { status: "refunded" } });
    await tx.orderStatusHistory.create({ data: { orderId: ret.orderId, fromStatus: "returned", toStatus: "refunded", note: `وجه مرجوعی برگشت داده شد — ${ret.returnNo}`, actorUserId: actor.userId } });
    return row;
  });
  const lines = JSON.parse(ret.linesJson) as Array<{ orderItemId: string; quantity: number }>;
  for (const line of lines) {
    await reverseEntitlementForOrderItem(line.orderItemId, `مرجوعی ${ret.returnNo}`, "ReturnRequest", ret.id, actor.userId);
  }
  await audit({ actorUserId: actor.userId, action: "order.return_refunded", entityType: "ReturnRequest", entityId: id, after: { gatewayReference: input.gatewayReference, refundAmountToman: ret.refundAmountToman }, requestId: meta.requestId, ip: meta.ip });
  if (ret.order.userId) {
    await dispatchNotification({
      kind: "return_update",
      userId: ret.order.userId,
      titleFa: "وجه سفارش برگشت داده شد",
      bodyFa: `مبلغ ${ret.refundAmountToman.toLocaleString("en-US")} تومان بابت مرجوعی ${ret.returnNo} به شما بازگشت داده شد.`,
      link: "/account/orders",
      relatedType: "ReturnRequest",
      relatedId: id,
    });
  }
  return updated;
}

export async function listReturns(params: { status?: string; page: number; pageSize: number }) {
  const where = { ...(params.status ? { status: params.status } : {}) };
  const [rows, total] = await Promise.all([
    db.returnRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { order: { select: { orderNo: true, contactName: true, status: true, totalToman: true } } },
    }),
    db.returnRequest.count({ where }),
  ]);
  return { rows, total };
}

// ---------------------------------------------------------------------------
// Read models — office, account, guest tracking
// ---------------------------------------------------------------------------
export async function listOrders(params: { q?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(params.status ? { status: params.status } : {}),
    ...(params.q ? { OR: [{ orderNo: { contains: params.q } }, { contactName: { contains: params.q } }, { contactPhone: { contains: params.q } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { _count: { select: { items: true } }, shipments: { select: { shipmentNo: true, status: true, trackingNumber: true } } },
    }),
    db.order.count({ where }),
  ]);
  return { rows, total };
}

export async function getOrderDetail(id: string) {
  const order = await db.order.findUnique({
    where: { id },
    include: {
      items: true,
      history: { orderBy: { createdAt: "asc" } },
      invoice: true,
      shipments: { include: { method: true, events: { orderBy: { createdAt: "asc" } } } },
      returns: true,
      transactions: { select: { id: true, authority: true, status: true, amountToman: true, referenceNo: true, subjectType: true, gateway: true } },
      entitlements: { include: { producer: { include: { person: { select: { firstName: true, lastName: true } } } } } },
    },
  });
  if (!order || order.deletedAt) throw errors.notFound("Order not found");
  const customer = order.personId ? await db.person.findUnique({ where: { id: order.personId }, select: { firstName: true, lastName: true, phone: true } }) : null;
  return { ...order, person: customer };
}

export async function listOwnOrders(userId: string, page: number, pageSize: number) {
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { items: true, shipments: { select: { trackingNumber: true, status: true } } },
    }),
    db.order.count({ where: { userId, deletedAt: null } }),
  ]);
  return { rows, total };
}

export async function getOwnOrder(userId: string, id: string) {
  const order = await db.order.findUnique({
    where: { id },
    include: { items: true, history: { orderBy: { createdAt: "asc" } }, invoice: true, shipments: true, returns: true },
  });
  if (!order || order.deletedAt || order.userId !== userId) throw errors.notFound("Order not found");
  return order;
}

/** Guest tracking: orderNo + matching phone (privacy-preserving). */
export async function trackGuestOrder(orderNo: string, phone: string) {
  const order = await db.order.findUnique({
    where: { orderNo },
    select: {
      orderNo: true, status: true, contactPhone: true, totalToman: true, createdAt: true, paidAt: true,
      items: { select: { nameSnapshot: true, quantity: true, unitPriceToman: true } },
      history: { select: { toStatus: true, note: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      shipments: { select: { trackingNumber: true, status: true } },
    },
  });
  if (!order || order.contactPhone !== phone.replace(/[\s-]/g, "")) {
    throw errors.notFound("Order not found for this tracking info");
  }
  const { contactPhone, ...safe } = order;
  void contactPhone;
  return safe;
}

// ---------------------------------------------------------------------------
// Store dashboard (§10) — live aggregates only
// ---------------------------------------------------------------------------
export async function storeDashboard() {
  await sweepExpiredReservations().catch(() => 0);
  const [totalOrders, pendingOrders, paidAgg, bestSellers, lowStock, backlog, earningsAgg, pendingPayoutsAgg, openReturns] = await Promise.all([
    db.order.count({ where: { deletedAt: null } }),
    db.order.count({ where: { status: "paid", deletedAt: null } }),
    db.order.aggregate({ where: { status: { in: ["paid", "processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed"] }, deletedAt: null }, _sum: { totalToman: true }, _count: true }),
    db.orderItem.groupBy({ by: ["nameSnapshot"], _sum: { quantity: true, lineTotalToman: true }, orderBy: { _sum: { quantity: "desc" } }, take: 5 }),
    db.inventoryItem.findMany({ where: { deletedAt: null, isActive: true, reorderPoint: { gt: 0 } }, include: { balances: true } }),
    db.productionTask.count({ where: { status: { in: ["assigned", "in_progress"] } } }),
    db.producerLedgerEntry.aggregate({ where: { entryType: "earning" }, _sum: { amountToman: true } }),
    db.producerPayout.aggregate({ where: { status: { in: ["pending_approval", "approved"] } }, _sum: { amountToman: true }, _count: true }),
    db.returnRequest.count({ where: { status: { in: ["requested", "approved", "received"] } } }),
  ]);
  const lowStockRows = lowStock
    .map((item) => ({ id: item.id, sku: item.sku, nameFa: item.nameFa, reorderPoint: item.reorderPoint, onHand: item.balances.reduce((s, b) => s + b.qtyOnHand, 0) }))
    .filter((r) => r.onHand <= r.reorderPoint);
  const pendingEarnings = await db.producerEntitlement.aggregate({ where: { status: { in: ["pending", "approved"] } }, _sum: { amountToman: true } });
  return {
    totalOrders,
    pendingOrders,
    salesToman: paidAgg._sum.totalToman ?? 0,
    bestSellers: bestSellers.map((b) => ({ name: b.nameSnapshot, qty: b._sum.quantity ?? 0, revenue: b._sum.lineTotalToman ?? 0 })),
    lowStock: lowStockRows,
    productionBacklog: backlog,
    producerEarningsToman: earningsAgg._sum.amountToman ?? 0,
    pendingEarningsToman: pendingEarnings._sum.amountToman ?? 0,
    pendingPayoutsToman: pendingPayoutsAgg._sum.amountToman ?? 0,
    pendingPayoutsCount: pendingPayoutsAgg._count,
    openReturns,
  };
}
