/**
 * Production workflows (owner STAGE 4 §3).
 *
 * Workshop → WorkOrder → ProductionTask (assigned to producers) with quality
 * inspection, rejection/rework and finished-goods registration into inventory.
 * Costs (materials + other) are tracked on the work order; every state change
 * is audited. Raw-material consumption for a work order goes through the
 * inventory engine (production_consumption movements) — never ad-hoc.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextWorkshopNo, nextWorkOrderNo, nextTaskNo } from "@/modules/codes";
import { moveStock } from "@/modules/shop/inventory.service";
import {
  WORK_ORDER_STATUSES, WORK_ORDER_WORKFLOW, TASK_STATUSES, TASK_WORKFLOW,
} from "./validators";

// ---------------------------------------------------------------------------
// Workshops
// ---------------------------------------------------------------------------
export async function createWorkshop(input: { nameFa: string; location?: string; capacity?: number; notes?: string }, actor: { userId: string }, meta: RequestMeta) {
  const workshop = await db.productionWorkshop.create({
    data: { workshopNo: await nextWorkshopNo(), nameFa: input.nameFa, location: input.location, capacity: input.capacity, notes: input.notes, createdById: actor.userId },
  });
  await audit({ actorUserId: actor.userId, action: "production.workshop_created", entityType: "ProductionWorkshop", entityId: workshop.id, after: { workshopNo: workshop.workshopNo }, requestId: meta.requestId, ip: meta.ip });
  return workshop;
}

export async function listWorkshops() {
  return db.productionWorkshop.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { producers: true } } },
  });
}

// ---------------------------------------------------------------------------
// Work orders
// ---------------------------------------------------------------------------
export async function createWorkOrder(
  input: { titleFa: string; productId?: string; workshopId?: string; targetQty: number; dueOn?: Date; priority?: string; notes?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (!Number.isInteger(input.targetQty) || input.targetQty < 1) {
    throw errors.validationFa("Target quantity must be positive", "تعداد هدف باید مثبت باشد.");
  }
  if (input.productId) {
    const p = await db.product.findUnique({ where: { id: input.productId } });
    if (!p || p.deletedAt) throw errors.notFound("Product not found");
  }
  if (input.workshopId) {
    const w = await db.productionWorkshop.findUnique({ where: { id: input.workshopId } });
    if (!w || w.deletedAt) throw errors.notFound("Workshop not found");
  }
  const order = await db.workOrder.create({
    data: {
      workOrderNo: await nextWorkOrderNo(),
      titleFa: input.titleFa,
      productId: input.productId,
      workshopId: input.workshopId,
      targetQty: input.targetQty,
      dueOn: input.dueOn,
      priority: input.priority ?? "normal",
      notes: input.notes,
      responsibleUserId: actor.userId,
      createdById: actor.userId,
      status: "planned",
    },
  });
  await audit({ actorUserId: actor.userId, action: "production.workorder_created", entityType: "WorkOrder", entityId: order.id, after: { workOrderNo: order.workOrderNo, targetQty: order.targetQty }, requestId: meta.requestId, ip: meta.ip });
  return order;
}

export async function transitionWorkOrder(id: string, to: string, note: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const order = await db.workOrder.findUnique({ where: { id }, include: { tasks: true } });
  if (!order || order.deletedAt) throw errors.notFound("Work order not found");
  if (!WORK_ORDER_STATUSES.includes(to as never)) throw errors.validation("Unknown target status");
  const allowed = (WORK_ORDER_WORKFLOW as Record<string, readonly string[]>)[order.status] ?? [];
  if (!allowed.includes(to)) {
    throw errors.business(`Transition ${order.status} → ${to} is not allowed`, `گذار وضعیت از «${order.status}» به «${to}» مجاز نیست.`);
  }
  if (to === "completed" && order.producedQty <= 0) {
    throw errors.business("Cannot complete a work order with zero production", "تکمیل دستور کار بدون ثبت تولید ممکن نیست.");
  }
  const updated = await db.workOrder.update({ where: { id }, data: { status: to, version: { increment: 1 } } });
  await audit({ actorUserId: actor.userId, action: "production.workorder_status_changed", entityType: "WorkOrder", entityId: id, before: { status: order.status }, after: { status: to, note }, requestId: meta.requestId, ip: meta.ip });
  void order;
  return updated;
}

/** Consume raw material for a work order (inventory-safe). */
export async function consumeMaterials(
  workOrderId: string,
  lines: Array<{ itemId: string; quantity: number }>,
  actor: { userId: string },
  meta: RequestMeta,
) {
  const order = await db.workOrder.findUnique({ where: { id: workOrderId } });
  if (!order || order.deletedAt) throw errors.notFound("Work order not found");
  if (["completed", "cancelled"].includes(order.status)) {
    throw errors.business("Work order is closed", "دستور کار بسته شده است.");
  }
  let totalCost = 0;
  const details: Array<{ itemId: string; quantity: number; unitCost: number }> = [];
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw errors.validationFa("Material quantities must be positive", "مقادیر مواد باید مثبت باشد.");
    }
    const item = await db.inventoryItem.findUnique({ where: { id: line.itemId } });
    if (!item || item.deletedAt || item.kind !== "raw_material") {
      throw errors.validationFa("Only raw materials can be consumed", "فقط مواد اولیه قابل مصرف است.");
    }
    await moveStock({
      itemId: line.itemId,
      warehouseId: (await defaultWarehouseId()),
      movementType: "production_consumption",
      qty: -line.quantity,
      refType: "WorkOrder",
      refId: workOrderId,
      note: `مصرف در دستور کار ${order.workOrderNo}`,
      actorUserId: actor.userId,
    });
    totalCost += item.unitCostToman * line.quantity;
    details.push({ itemId: line.itemId, quantity: line.quantity, unitCost: item.unitCostToman });
  }
  const updated = await db.workOrder.update({
    where: { id: workOrderId },
    data: { materialCostToman: { increment: totalCost }, version: { increment: 1 } },
  });
  await audit({ actorUserId: actor.userId, action: "production.materials_consumed", entityType: "WorkOrder", entityId: workOrderId, after: { costToman: totalCost, lines: details }, requestId: meta.requestId, ip: meta.ip });
  return { workOrder: updated, consumedCostToman: totalCost };
}

export async function defaultWarehouseId(): Promise<string> {
  const wh = await db.warehouse.findFirst({ where: { isActive: true, deletedAt: null }, orderBy: { createdAt: "asc" } });
  if (!wh) throw errors.business("No active warehouse exists", "هیچ انبار فعالی وجود ندارد. ابتدا انبار بسازید.");
  return wh.id;
}

export async function listWorkOrders(params: { q?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(params.status ? { status: params.status } : {}),
    ...(params.q ? { OR: [{ titleFa: { contains: params.q } }, { workOrderNo: { contains: params.q } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.workOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { _count: { select: { tasks: true, inspections: true } } },
    }),
    db.workOrder.count({ where }),
  ]);
  const productIds = [...new Set(rows.map((r) => r.productId).filter((x): x is string => !!x))];
  const workshopIds = [...new Set(rows.map((r) => r.workshopId).filter((x): x is string => !!x))];
  const [products, workshops] = await Promise.all([
    productIds.length ? db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, nameFa: true, sku: true } }) : [],
    workshopIds.length ? db.productionWorkshop.findMany({ where: { id: { in: workshopIds } }, select: { id: true, nameFa: true } }) : [],
  ]);
  const productMap = new Map(products.map((p): [string, typeof p] => [p.id, p]));
  const workshopMap = new Map(workshops.map((w): [string, typeof w] => [w.id, w]));
  return {
    rows: rows.map((r) => ({
      ...r,
      product: r.productId ? productMap.get(r.productId) ?? null : null,
      workshop: r.workshopId ? workshopMap.get(r.workshopId) ?? null : null,
    })),
    total,
  };
}

export async function getWorkOrder(id: string) {
  const order = await db.workOrder.findUnique({
    where: { id },
    include: {
      tasks: {
        orderBy: { createdAt: "desc" },
        include: { producer: { include: { person: { select: { firstName: true, lastName: true } } } } },
      },
      inspections: { orderBy: { inspectedAt: "desc" } },
    },
  });
  if (!order || order.deletedAt) throw errors.notFound("Work order not found");
  const [targetProduct, workshop] = await Promise.all([
    order.productId ? db.product.findUnique({ where: { id: order.productId }, select: { id: true, nameFa: true, sku: true, productNo: true } }) : null,
    order.workshopId ? db.productionWorkshop.findUnique({ where: { id: order.workshopId } }) : null,
  ]);
  return { ...order, product: targetProduct, workshop };
}

// ---------------------------------------------------------------------------
// Production tasks (assignment to producers)
// ---------------------------------------------------------------------------
export async function createTask(
  input: { workOrderId: string; producerId: string; productId?: string; quantity: number; instructions?: string; dueOn?: Date },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const order = await db.workOrder.findUnique({ where: { id: input.workOrderId } });
  if (!order || order.deletedAt) throw errors.notFound("Work order not found");
  if (["completed", "cancelled"].includes(order.status)) {
    throw errors.business("Work order is closed", "دستور کار بسته شده است.");
  }
  const producer = await db.producer.findUnique({ where: { id: input.producerId }, include: { person: { select: { firstName: true, lastName: true } } } });
  if (!producer || producer.deletedAt || producer.status !== "active") {
    throw errors.business("Producer is not active", "تولیدگر فعال نیست.");
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw errors.validationFa("Quantity must be positive", "تعداد باید مثبت باشد.");
  }
  const task = await db.productionTask.create({
    data: {
      taskNo: await nextTaskNo(),
      workOrderId: input.workOrderId,
      productId: input.productId ?? order.productId,
      producerId: input.producerId,
      quantity: input.quantity,
      instructions: input.instructions,
      dueOn: input.dueOn,
      status: "assigned",
      createdById: actor.userId,
    },
  });
  await audit({ actorUserId: actor.userId, action: "production.task_assigned", entityType: "ProductionTask", entityId: task.id, after: { taskNo: task.taskNo, producerNo: producer.producerNo, quantity: task.quantity }, requestId: meta.requestId, ip: meta.ip });
  if (producer.userId) {
    await import("@/modules/shop/notify.service").then((n) =>
      n.dispatchNotification({
        kind: "production_task_assigned",
        userId: producer.userId,
        titleFa: "تکلیف تولید جدید",
        bodyFa: `تکلیف ${task.taskNo} برای ${task.quantity} عدد به شما واگذار شد. ${order.titleFa}`,
        link: "/account/producer",
        relatedType: "ProductionTask",
        relatedId: task.id,
      }),
    );
  }
  return task;
}

/** Office-side task actions (cancel/approve/reject/rework after submission). */
export async function reviewTask(
  id: string,
  action: "approve" | "reject" | "cancel",
  input: { approvedQty?: number; reviewNote?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const task = await db.productionTask.findUnique({ where: { id }, include: { workOrder: true, producer: true } });
  if (!task) throw errors.notFound("Task not found");
  const allowed = (TASK_WORKFLOW as Record<string, readonly string[]>)[task.status] ?? [];
  if (!allowed.includes(action === "approve" ? "approved" : action === "reject" ? "rejected" : "cancelled")) {
    throw errors.business(`Task in status ${task.status} cannot be ${action}d`, `تکلیف در وضعیت «${task.status}» قابل انجام این عملیات نیست.`);
  }
  if (action === "approve") {
    const approvedQty = input.approvedQty ?? task.completedQty;
    if (!Number.isInteger(approvedQty) || approvedQty < 0 || approvedQty > task.quantity) {
      throw errors.validationFa("Approved quantity out of range", "تعداد تأییدشده خارج از محدوده است.");
    }
    const updated = await db.$transaction(async (tx) => {
      const t = await tx.productionTask.update({
        where: { id },
        data: { status: "approved", completedQty: approvedQty, reviewedAt: new Date(), reviewedById: actor.userId, reviewNote: input.reviewNote, completedAt: new Date() },
      });
      await tx.workOrder.update({
        where: { id: task.workOrderId },
        data: { producedQty: { increment: approvedQty }, otherCostToman: { increment: 0 }, version: { increment: 1 } },
      });
      return t;
    });
    await audit({ actorUserId: actor.userId, action: "production.task_approved", entityType: "ProductionTask", entityId: id, after: { approvedQty, reviewNote: input.reviewNote }, requestId: meta.requestId, ip: meta.ip });
    if (task.producer.userId) {
      await import("@/modules/shop/notify.service").then((n) =>
        n.dispatchNotification({
          kind: "production_task_feedback",
          userId: task.producer.userId,
          titleFa: "تکلیف تولید شما تأیید شد",
          bodyFa: `تکلیف ${task.taskNo} به تعداد ${approvedQty} عدد تأیید شد. ${input.reviewNote ?? ""}`,
          link: "/account/producer",
          relatedType: "ProductionTask",
          relatedId: id,
        }),
      );
    }
    return updated;
  }
  if (action === "reject") {
    const updated = await db.productionTask.update({
      where: { id },
      data: { status: "rejected", reviewedAt: new Date(), reviewedById: actor.userId, reviewNote: input.reviewNote ?? "rejected" },
    });
    await audit({ actorUserId: actor.userId, action: "production.task_rejected", entityType: "ProductionTask", entityId: id, before: { status: task.status }, after: { reviewNote: input.reviewNote }, requestId: meta.requestId, ip: meta.ip });
    if (task.producer.userId) {
      await import("@/modules/shop/notify.service").then((n) =>
        n.dispatchNotification({
          kind: "production_task_feedback",
          userId: task.producer.userId,
          titleFa: "تکلیف تولید نیاز به اصلاح دارد",
          bodyFa: `تکلیف ${task.taskNo} رد شد. ${input.reviewNote ?? ""}`,
          link: "/account/producer",
          relatedType: "ProductionTask",
          relatedId: id,
        }),
      );
    }
    return updated;
  }
  const updated = await db.productionTask.update({ where: { id }, data: { status: "cancelled", reviewedById: actor.userId } });
  await audit({ actorUserId: actor.userId, action: "production.task_cancelled", entityType: "ProductionTask", entityId: id, requestId: meta.requestId, ip: meta.ip });
  void task;
  return updated;
}

// ---------------------------------------------------------------------------
// Quality control
// ---------------------------------------------------------------------------
export async function recordInspection(
  input: { workOrderId?: string; taskId?: string; result: string; passedQty?: number; rejectedQty?: number; findings?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (!["pass", "fail", "rework"].includes(input.result)) throw errors.validation("Unknown inspection result");
  if (!input.workOrderId && !input.taskId) throw errors.validation("workOrderId or taskId required");
  if (input.workOrderId) {
    const wo = await db.workOrder.findUnique({ where: { id: input.workOrderId } });
    if (!wo || wo.deletedAt) throw errors.notFound("Work order not found");
  }
  if (input.taskId) {
    const t = await db.productionTask.findUnique({ where: { id: input.taskId } });
    if (!t) throw errors.notFound("Task not found");
  }
  const inspection = await db.qualityInspection.create({
    data: {
      workOrderId: input.workOrderId,
      taskId: input.taskId,
      inspectorUserId: actor.userId,
      result: input.result,
      passedQty: input.passedQty ?? 0,
      rejectedQty: input.rejectedQty ?? 0,
      findings: input.findings,
    },
  });
  // Fail/rework puts the work order on quality hold; pass releases it back.
  if (input.workOrderId) {
    const wo = await db.workOrder.findUnique({ where: { id: input.workOrderId }, select: { status: true } });
    if (wo && input.result !== "pass" && !["completed", "cancelled"].includes(wo.status)) {
      await db.workOrder.update({ where: { id: input.workOrderId }, data: { status: "quality_hold", version: { increment: 1 } } });
    } else if (wo && input.result === "pass" && wo.status === "quality_hold") {
      await db.workOrder.update({ where: { id: input.workOrderId }, data: { status: "in_progress", version: { increment: 1 } } });
    }
  }
  await audit({
    actorUserId: actor.userId, action: "production.quality_inspected", entityType: "QualityInspection", entityId: inspection.id,
    after: { result: input.result, passedQty: input.passedQty ?? 0, rejectedQty: input.rejectedQty ?? 0, findings: input.findings },
    requestId: meta.requestId, ip: meta.ip,
  });
  return inspection;
}

/**
 * Register finished goods from a completed work order: creates/updates the
 * inventory item for the product and receipts `quantity` units at the batch
 * unit cost (material + other costs / producedQty).
 */
export async function registerFinishedGoods(
  workOrderId: string,
  input: { quantity: number; productId?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const order = await db.workOrder.findUnique({ where: { id: workOrderId } });
  if (!order || order.deletedAt) throw errors.notFound("Work order not found");
  const productId = input.productId ?? order.productId;
  if (!productId) throw errors.validation("productId required");
  const product = await db.product.findUnique({ where: { id: productId } });
  if (!product || product.deletedAt) throw errors.notFound("Product not found");
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw errors.validationFa("Quantity must be positive", "تعداد باید مثبت باشد.");
  }
  if (order.producedQty + input.quantity > order.targetQty) {
    throw errors.business("Registered quantity exceeds target", "مقدار ثبت‌شده از هدف تولید بیشتر است.");
  }
  const unitCost = order.producedQty + input.quantity > 0
    ? Math.round((order.materialCostToman + order.otherCostToman) / (order.producedQty + input.quantity))
    : product.costToman;

  const item = await ensureFinishedGoodsItem(product.id, product.nameFa, product.sku, actor.userId);
  await moveStock({
    itemId: item.id,
    warehouseId: await defaultWarehouseId(),
    movementType: "production_output",
    qty: input.quantity,
    unitCostToman: unitCost,
    refType: "WorkOrder",
    refId: workOrderId,
    note: `ثبت کالای تولیدی دستور کار ${order.workOrderNo}`,
    actorUserId: actor.userId,
    costAverage: true,
  });
  await db.workOrder.update({ where: { id: workOrderId }, data: { producedQty: { increment: input.quantity }, version: { increment: 1 } } });
  await db.product.update({ where: { id: product.id }, data: { costToman: unitCost } });
  await audit({
    actorUserId: actor.userId, action: "production.finished_goods_registered", entityType: "WorkOrder", entityId: workOrderId,
    after: { productSku: product.sku, quantity: input.quantity, unitCostToman: unitCost },
    requestId: meta.requestId, ip: meta.ip,
  });
  return { ok: true, quantity: input.quantity, unitCostToman: unitCost };
}

/** Find-or-create the finished-good inventory item bound to a product. */
export async function ensureFinishedGoodsItem(productId: string, nameFa: string, sku: string, actorUserId: string) {
  const existing = await db.inventoryItem.findFirst({ where: { productId, kind: "finished_good", deletedAt: null } });
  if (existing) return existing;
  return db.inventoryItem.create({
    data: { sku: `FG-${sku}`, nameFa, kind: "finished_good", unit: "عدد", productId, createdById: actorUserId },
  });
}

// ---------------------------------------------------------------------------
// Production dashboard aggregates
// ---------------------------------------------------------------------------
export async function productionOverview() {
  const [openOrders, inProgress, qualityHold, backlogQty, activeProducers] = await Promise.all([
    db.workOrder.count({ where: { status: "planned", deletedAt: null } }),
    db.workOrder.count({ where: { status: { in: ["released", "in_progress"] }, deletedAt: null } }),
    db.workOrder.count({ where: { status: "quality_hold", deletedAt: null } }),
    db.productionTask.aggregate({ where: { status: { in: ["assigned", "in_progress"] } }, _sum: { quantity: true } }),
    db.producer.count({ where: { status: "active", deletedAt: null } }),
  ]);
  return {
    openOrders, inProgress, qualityHold,
    backlogQty: backlogQty._sum.quantity ?? 0,
    activeProducers,
  };
}
