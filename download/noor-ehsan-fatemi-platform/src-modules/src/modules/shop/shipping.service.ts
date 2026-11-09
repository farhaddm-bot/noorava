/**
 * Shipping & fulfillment (owner STAGE 4 §9, D-024).
 *
 * A thin provider abstraction today backed by a manual/console carrier so a
 * real Iranian provider (پست پیشتاز / تیپاکس / ... ) can plug in without
 * touching order flows: providers implement `ShippingProvider`.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextShipmentNo } from "@/modules/codes";
import { dispatchNotification } from "./notify.service";

export const SHIPMENT_STATUSES = ["created", "label_printed", "in_transit", "delivered", "failed", "returned"] as const;

export interface ShipmentCreationResult {
  trackingNumber: string;
  carrierCode: string;
  labelData: Record<string, unknown>;
}

/** D-024 abstraction — future Iranian post/logistics providers implement this. */
export interface ShippingProvider {
  code: string;
  createShipment(args: { orderNo: string; receiverName: string; receiverPhone: string; address: string; weightGrams: number; methodCode: string }): Promise<ShipmentCreationResult>;
  track(trackingNumber: string): Promise<{ status: string; events: Array<{ status: string; at: string; note?: string }> }>;
}

class ManualProvider implements ShippingProvider {
  code = "manual";
  async createShipment(args: { orderNo: string }): Promise<ShipmentCreationResult> {
    const trackingNumber = `MAN${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 900 + 100)}`;
    return {
      trackingNumber,
      carrierCode: this.code,
      labelData: { generatedAt: new Date().toISOString(), ...args },
    };
  }
  async track(trackingNumber: string) {
    return { status: "unknown", events: [{ status: "registered", at: new Date().toISOString(), note: `Manual carrier — tracking ${trackingNumber}` }] };
  }
}

const PROVIDERS: Record<string, ShippingProvider> = {
  manual: new ManualProvider(),
};

export function providerFor(code: string | null | undefined): ShippingProvider {
  return PROVIDERS[code ?? "manual"] ?? PROVIDERS.manual!;
}

export function shippingCostFor(method: { baseCostToman: number; perKgCostToman: number; freeOverToman: number | null }, subtotalToman: number, weightGrams: number): number {
  if (method.freeOverToman !== null && method.freeOverToman !== undefined && subtotalToman >= method.freeOverToman) return 0;
  const kg = Math.ceil(Math.max(0, weightGrams) / 1000);
  return method.baseCostToman + method.perKgCostToman * Math.max(0, kg - 1);
}

export async function listShippingMethods(onlyActive = true) {
  return db.shippingMethod.findMany({
    where: onlyActive ? { isActive: true } : {},
    orderBy: { baseCostToman: "asc" },
  });
}

export async function createShippingMethod(input: { code: string; nameFa: string; provider?: string; baseCostToman: number; perKgCostToman?: number; freeOverToman?: number }, actor: { userId: string }, meta: RequestMeta) {
  const existing = await db.shippingMethod.findUnique({ where: { code: input.code } });
  if (existing) throw errors.conflict("Shipping method code exists", "این کد روش ارسال قبلاً ثبت شده است.");
  const method = await db.shippingMethod.create({
    data: {
      code: input.code, nameFa: input.nameFa, provider: input.provider ?? "manual",
      baseCostToman: input.baseCostToman, perKgCostToman: input.perKgCostToman ?? 0, freeOverToman: input.freeOverToman,
    },
  });
  await audit({ actorUserId: actor.userId, action: "shipping.method_created", entityType: "ShippingMethod", entityId: method.id, after: { code: method.code }, requestId: meta.requestId, ip: meta.ip });
  return method;
}

// ---------------------------------------------------------------------------
// Shipments
// ---------------------------------------------------------------------------
export async function createShipment(orderId: string, input: { methodId?: string; notes?: string }, actor: { userId: string }, meta: RequestMeta) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order || order.deletedAt) throw errors.notFound("Order not found");
  if (!["paid", "processing", "preparing", "ready_to_ship"].includes(order.status)) {
    throw errors.business("Order is not in a shippable state", "این سفارش در وضعیت قابل ارسال نیست.");
  }
  const method = input.methodId
    ? await db.shippingMethod.findUnique({ where: { id: input.methodId } })
    : await db.shippingMethod.findUnique({ where: { id: order.shippingMethodId } });
  if (!method || !method.isActive) throw errors.notFound("Shipping method not found");

  const provider = providerFor(method.provider);
  const weightGrams = 0; // per-line weight snapshot kept simple in v1
  const created = await provider.createShipment({
    orderNo: order.orderNo,
    receiverName: order.contactName,
    receiverPhone: order.contactPhone,
    address: `${order.province} ${order.city} ${order.addressLine}`,
    weightGrams,
    methodCode: method.code,
  });
  const shipment = await db.shipment.create({
    data: {
      shipmentNo: await nextShipmentNo(),
      orderId,
      methodId: method.id,
      trackingNumber: created.trackingNumber,
      carrierCode: created.carrierCode,
      status: "label_printed",
      labelDataJson: JSON.stringify(created.labelData),
      notes: input.notes,
      createdById: actor.userId,
      events: { create: { status: "label_printed", note: "برچسب ارسال صادر شد", actorUserId: actor.userId } },
    },
  });
  await audit({ actorUserId: actor.userId, action: "shipping.shipment_created", entityType: "Shipment", entityId: shipment.id, after: { shipmentNo: shipment.shipmentNo, trackingNumber: created.trackingNumber }, requestId: meta.requestId, ip: meta.ip });
  return shipment;
}

export async function transitionShipment(id: string, to: string, note: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const shipment = await db.shipment.findUnique({ where: { id }, include: { order: true } });
  if (!shipment) throw errors.notFound("Shipment not found");
  if (!SHIPMENT_STATUSES.includes(to as never)) throw errors.validation("Unknown shipment status");
  const allowed: Record<string, string[]> = {
    created: ["label_printed", "failed"],
    label_printed: ["in_transit", "failed"],
    in_transit: ["delivered", "failed", "returned"],
    delivered: ["returned"],
    failed: ["label_printed"],
    returned: [],
  };
  if (!allowed[shipment.status]?.includes(to)) {
    throw errors.business(`Shipment transition ${shipment.status} → ${to} is not allowed`, `گذار وضعیت ارسال از «${shipment.status}» به «${to}» مجاز نیست.`);
  }
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.shipment.update({
      where: { id },
      data: {
        status: to,
        shippedAt: to === "in_transit" ? new Date() : shipment.shippedAt,
        deliveredAt: to === "delivered" ? new Date() : shipment.deliveredAt,
      },
    });
    await tx.shipmentEvent.create({ data: { shipmentId: id, status: to, note, actorUserId: actor.userId } });
    return row;
  });
  // Mirror the delivery onto the order lifecycle.
  if (to === "in_transit" && ["paid", "processing", "preparing", "ready_to_ship"].includes(shipment.order.status)) {
    const { transitionOrder } = await import("./orders.service");
    await transitionOrder(shipment.order.id, "shipped", `ارسال ${shipment.shipmentNo} — کد رهگیری ${shipment.trackingNumber}`, { userId: actor.userId, system: false }, meta);
  }
  if (to === "delivered" && ["shipped"].includes(shipment.order.status)) {
    const { transitionOrder } = await import("./orders.service");
    await transitionOrder(shipment.order.id, "delivered", `تحویل به مشتری — مرسولهٔ ${shipment.shipmentNo}`, { userId: actor.userId, system: false }, meta);
  }
  if (to === "returned" && !["returned", "refunded", "cancelled"].includes(shipment.order.status)) {
    const { transitionOrder } = await import("./orders.service");
    await transitionOrder(shipment.order.id, "returned", `بازگشت مرسولهٔ ${shipment.shipmentNo}`, { userId: actor.userId, system: false }, meta);
  }
  await audit({ actorUserId: actor.userId, action: "shipping.status_changed", entityType: "Shipment", entityId: id, before: { status: shipment.status }, after: { status: to, note }, requestId: meta.requestId, ip: meta.ip });
  if (["in_transit", "delivered"].includes(to) && shipment.order.userId) {
    await dispatchNotification({
      kind: to === "in_transit" ? "order_shipped" : "order_delivered",
      userId: shipment.order.userId,
      titleFa: to === "in_transit" ? "سفارش شما ارسال شد" : "سفارش شما تحویل داده شد",
      bodyFa: to === "in_transit"
        ? `سفارش ${shipment.order.orderNo} با کد رهگیری ${shipment.trackingNumber} تحویل پست شد.`
        : `سفارش ${shipment.order.orderNo} با موفقیت تحویل شد. از خرید شما سپاسگزاریم.`,
      link: "/account/orders",
      relatedType: "Order",
      relatedId: shipment.orderId,
    });
  }
  return updated;
}

export async function listShipments(params: { status?: string; page: number; pageSize: number }) {
  const where = { ...(params.status ? { status: params.status } : {}) };
  const [rows, total] = await Promise.all([
    db.shipment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { order: { select: { orderNo: true, contactName: true, status: true } }, method: { select: { nameFa: true, provider: true } } },
    }),
    db.shipment.count({ where }),
  ]);
  return { rows, total };
}
