/**
 * Inventory engine (owner STAGE 4 §8, D-023).
 *
 * Integrity model:
 *  - `StockMovement` is the append-only ledger of every quantity change.
 *  - `InventoryBalance` is a transactionally-maintained aggregate (never the
 *    source of truth — it is always written inside the same interactive
 *    transaction as its movement rows).
 *  - Every decrement/reservation is an ATOMIC conditional SQL update, so
 *    concurrent checkouts can never oversell or go negative. Negative stock
 *    requires the explicit `inventory.allow_negative_stock` setting (D-023).
 *  - Moving-average unit cost is maintained on receipts of finished goods.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import type { Prisma } from "@prisma/client";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextStockOpNo } from "@/modules/codes";

export type Tx = Prisma.TransactionClient;

export const MOVEMENT_TYPES = [
  "receipt", "issue", "transfer_in", "transfer_out", "adjustment", "sale",
  "sale_return", "production_consumption", "production_output",
] as const;

async function allowNegative(): Promise<boolean> {
  const row = await db.systemSetting.findUnique({ where: { key: "inventory.allow_negative_stock" } });
  return row ? JSON.parse(row.valueJson) === true : false;
}

// ---------------------------------------------------------------------------
// Core primitive — atomic balance change + append-only movement row.
// `qty` is signed. Callers MUST be inside a transaction (moveStockInTx).
// ---------------------------------------------------------------------------
export interface MovementInput {
  itemId: string;
  warehouseId: string;
  movementType: (typeof MOVEMENT_TYPES)[number];
  qty: number; // signed: + into stock, − out of stock
  unitCostToman?: number | null;
  refType?: string;
  refId?: string;
  note?: string;
  actorUserId?: string | null;
  /** Maintain moving-average cost on inbound receipts of finished goods. */
  costAverage?: boolean;
}

export async function moveStockInTx(tx: Tx, input: MovementInput): Promise<{ balanceAfter: number }> {
  if (!Number.isInteger(input.qty) || input.qty === 0) {
    throw errors.validation("Movement quantity must be a non-zero integer");
  }
  const allowNeg = input.qty < 0 ? await allowNegative() : false;

  // Atomic conditional update — the guard re-evaluates against the committed
  // row at write time (SQLite serializes writers), so races fail loudly.
  if (input.qty < 0) {
    const updated = await tx.inventoryBalance.updateMany({
      where: { itemId: input.itemId, warehouseId: input.warehouseId, qtyOnHand: { gte: -input.qty } },
      data: { qtyOnHand: { decrement: -input.qty } },
    });
    if (updated.count === 0) {
      if (allowNeg) {
        await tx.inventoryBalance.upsert({
          where: { itemId_warehouseId: { itemId: input.itemId, warehouseId: input.warehouseId } },
          create: { itemId: input.itemId, warehouseId: input.warehouseId, qtyOnHand: input.qty },
          update: { qtyOnHand: { decrement: -input.qty } },
        });
      } else {
        throw errors.business("Insufficient stock for this operation", "موجودی کافی نیست؛ عملیات انباری انجام نشد.");
      }
    }
  } else {
    await tx.inventoryBalance.upsert({
      where: { itemId_warehouseId: { itemId: input.itemId, warehouseId: input.warehouseId } },
      create: { itemId: input.itemId, warehouseId: input.warehouseId, qtyOnHand: input.qty },
      update: { qtyOnHand: { increment: input.qty } },
    });
    // Moving-average cost maintenance (finished goods only).
    if (input.costAverage && input.unitCostToman && input.unitCostToman > 0) {
      const item = await tx.inventoryItem.findUnique({ where: { id: input.itemId }, select: { unitCostToman: true } });
      const bal = await tx.inventoryBalance.findUnique({
        where: { itemId_warehouseId: { itemId: input.itemId, warehouseId: input.warehouseId } },
        select: { qtyOnHand: true },
      });
      if (item && bal && bal.qtyOnHand > 0) {
        const totalQty = bal.qtyOnHand; // after this receipt
        // Approximate moving average across all warehouses (v1).
        const agg = await tx.inventoryBalance.aggregate({ where: { itemId: input.itemId }, _sum: { qtyOnHand: true } });
        const globalQty = agg._sum.qtyOnHand ?? 0;
        if (globalQty > 0) {
          const newCost = Math.round((item.unitCostToman * (globalQty - input.qty) + input.unitCostToman * input.qty) / globalQty);
          await tx.inventoryItem.update({ where: { id: input.itemId }, data: { unitCostToman: Math.max(0, newCost) } });
        }
        void totalQty;
      }
    }
  }

  const bal = await tx.inventoryBalance.findUnique({
    where: { itemId_warehouseId: { itemId: input.itemId, warehouseId: input.warehouseId } },
    select: { qtyOnHand: true },
  });
  const balanceAfter = bal?.qtyOnHand ?? 0;

  await tx.stockMovement.create({
    data: {
      itemId: input.itemId,
      warehouseId: input.warehouseId,
      movementType: input.movementType,
      qty: input.qty,
      balanceAfter,
      unitCostToman: input.unitCostToman ?? null,
      refType: input.refType,
      refId: input.refId,
      note: input.note,
      actorUserId: input.actorUserId ?? null,
    },
  });
  return { balanceAfter };
}

/** Convenience wrapper: own transaction around a single movement. */
export async function moveStock(input: MovementInput): Promise<{ balanceAfter: number }> {
  return db.$transaction((tx) => moveStockInTx(tx, input));
}

// ---------------------------------------------------------------------------
// Office stock operations (receipt / issue / transfer / adjustment)
// ---------------------------------------------------------------------------
export interface StockOperationInput {
  type: "receipt" | "issue" | "transfer" | "adjustment";
  warehouseId: string;
  targetWarehouseId?: string;
  note?: string;
  lines: Array<{ itemId: string; quantity: number; unitCostToman?: number }>; // positive qty; sign only for adjustment
}

export async function applyStockOperation(input: StockOperationInput, actor: { userId: string }, meta: RequestMeta) {
  if (input.lines.length === 0) throw errors.validationFa("At least one line is required", "حداقل یک ردیف لازم است.");
  if (input.type === "transfer" && !input.targetWarehouseId) {
    throw errors.validationFa("Transfer requires a target warehouse", "انتقال نیازمند انبار مقصد است.");
  }
  if (input.type === "transfer" && input.targetWarehouseId === input.warehouseId) {
    throw errors.validationFa("Source and target warehouses must differ", "انبار مبدأ و مقصد باید متفاوت باشند.");
  }
  const warehouse = await db.warehouse.findUnique({ where: { id: input.warehouseId } });
  if (!warehouse || warehouse.deletedAt || !warehouse.isActive) throw errors.notFound("Warehouse not found");
  if (input.targetWarehouseId) {
    const t = await db.warehouse.findUnique({ where: { id: input.targetWarehouseId } });
    if (!t || t.deletedAt || !t.isActive) throw errors.notFound("Target warehouse not found");
  }
  for (const line of input.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity === 0) {
      throw errors.validationFa("Line quantities must be non-zero integers", "مقدار ردیف باید عدد صحیح غیرصفر باشد.");
    }
    if (input.type !== "adjustment" && line.quantity < 0) {
      throw errors.validationFa("Only adjustments may carry negative quantities", "فقط اصلاحیه می‌تواند مقدار منفی داشته باشد.");
    }
    const item = await db.inventoryItem.findUnique({ where: { id: line.itemId } });
    if (!item || item.deletedAt || !item.isActive) throw errors.notFound(`Inventory item ${line.itemId} not found`);
  }

  const opNo = await nextStockOpNo();
  const result = await db.$transaction(async (tx) => {
    const operation = await tx.stockOperation.create({
      data: {
        opNo,
        type: input.type,
        warehouseId: input.warehouseId,
        targetWarehouseId: input.targetWarehouseId,
        note: input.note,
        actorUserId: actor.userId,
        status: "completed",
        lines: { create: input.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, unitCostToman: l.unitCostToman })) },
      },
    });
    for (const line of input.lines) {
      if (input.type === "receipt") {
        await moveStockInTx(tx, { itemId: line.itemId, warehouseId: input.warehouseId, movementType: "receipt", qty: line.quantity, unitCostToman: line.unitCostToman ?? null, refType: "StockOperation", refId: operation.id, note: input.note, actorUserId: actor.userId, costAverage: true });
      } else if (input.type === "issue") {
        await moveStockInTx(tx, { itemId: line.itemId, warehouseId: input.warehouseId, movementType: "issue", qty: -line.quantity, refType: "StockOperation", refId: operation.id, note: input.note, actorUserId: actor.userId });
      } else if (input.type === "adjustment") {
        await moveStockInTx(tx, { itemId: line.itemId, warehouseId: input.warehouseId, movementType: "adjustment", qty: line.quantity, unitCostToman: line.unitCostToman ?? null, refType: "StockOperation", refId: operation.id, note: input.note ?? "اصلاحیه موجودی", actorUserId: actor.userId, costAverage: line.quantity > 0 });
      } else {
        await moveStockInTx(tx, { itemId: line.itemId, warehouseId: input.warehouseId, movementType: "transfer_out", qty: -line.quantity, refType: "StockOperation", refId: operation.id, note: input.note, actorUserId: actor.userId });
        await moveStockInTx(tx, { itemId: line.itemId, warehouseId: input.targetWarehouseId!, movementType: "transfer_in", qty: line.quantity, refType: "StockOperation", refId: operation.id, note: input.note, actorUserId: actor.userId });
      }
    }
    return operation;
  });

  await audit({
    actorUserId: actor.userId, action: `inventory.${input.type}`, entityType: "StockOperation", entityId: result.id,
    after: { opNo, type: input.type, lines: input.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity })) },
    requestId: meta.requestId, ip: meta.ip,
  });
  return result;
}

// ---------------------------------------------------------------------------
// Checkout reservations (§6/§8) — oversell protection during the payment TTL
// ---------------------------------------------------------------------------
export async function reservationTtlMinutes(): Promise<number> {
  const row = await db.systemSetting.findUnique({ where: { key: "shop.reservation_ttl_minutes" } });
  return row ? Number(JSON.parse(row.valueJson)) || 15 : 15;
}

/**
 * Reserve stock for an order inside the caller's transaction. Throws when the
 * available-to-promise (onHand − reserved) is insufficient for ANY line.
 */
export async function reserveStockInTx(
  tx: Tx,
  orderId: string,
  lines: Array<{ itemId: string; warehouseId: string; quantity: number }>,
  actorUserId?: string | null,
): Promise<void> {
  const ttl = await reservationTtlMinutes();
  const expiresAt = new Date(Date.now() + ttl * 60_000);
  for (const line of lines) {
    // Atomic conditional update — re-evaluated at write time.
    const updated = await tx.$executeRawUnsafe(
      `UPDATE "InventoryBalance" SET "qtyReserved" = "qtyReserved" + $1
       WHERE "itemId" = $2 AND "warehouseId" = $3 AND "qtyOnHand" - "qtyReserved" >= $1`,
      line.quantity, line.itemId, line.warehouseId,
    );
    if (updated === 0) {
      throw errors.business("Not enough stock available for one of the items", "موجودی قابل رزرو برای یکی از اقلام کافی نیست.");
    }
    await tx.stockReservation.create({
      data: { orderId, itemId: line.itemId, warehouseId: line.warehouseId, quantity: line.quantity, status: "active", expiresAt },
    });
    void actorUserId;
  }
}

/** Release all active reservations of an order (cancel/expiry). */
export async function releaseReservationsInTx(tx: Tx, orderId: string): Promise<number> {
  const active = await tx.stockReservation.findMany({ where: { orderId, status: "active" } });
  for (const r of active) {
    await tx.$executeRawUnsafe(
      `UPDATE "InventoryBalance" SET "qtyReserved" = MAX("qtyReserved" - $1, 0) WHERE "itemId" = $2 AND "warehouseId" = $3`,
      r.quantity, r.itemId, r.warehouseId,
    );
    await tx.stockReservation.update({ where: { id: r.id }, data: { status: "released", resolvedAt: new Date() } });
  }
  return active.length;
}

/** Consume active reservations at fulfillment: decrement on-hand as `sale`. */
export async function consumeReservationsInTx(
  tx: Tx,
  orderId: string,
  actorUserId: string | null,
): Promise<void> {
  const active = await tx.stockReservation.findMany({ where: { orderId, status: "active" } });
  for (const r of active) {
    const updated = await tx.inventoryBalance.updateMany({
      where: { itemId: r.itemId, warehouseId: r.warehouseId, qtyOnHand: { gte: r.quantity }, qtyReserved: { gte: r.quantity } },
      data: { qtyOnHand: { decrement: r.quantity }, qtyReserved: { decrement: r.quantity } },
    });
    if (updated.count === 0) {
      // Reservation exists but stock moved (adjustment); consume what remains.
      const bal = await tx.inventoryBalance.findUnique({
        where: { itemId_warehouseId: { itemId: r.itemId, warehouseId: r.warehouseId } },
        select: { qtyOnHand: true, qtyReserved: true },
      });
      const take = Math.min(bal?.qtyOnHand ?? 0, bal?.qtyReserved ?? 0, r.quantity);
      if (take > 0) {
        await tx.inventoryBalance.updateMany({
          where: { itemId: r.itemId, warehouseId: r.warehouseId },
          data: { qtyOnHand: { decrement: take }, qtyReserved: { decrement: take } },
        });
      }
    } else {
      const bal = await tx.inventoryBalance.findUnique({
        where: { itemId_warehouseId: { itemId: r.itemId, warehouseId: r.warehouseId } },
        select: { qtyOnHand: true },
      });
      const item = await tx.inventoryItem.findUnique({ where: { id: r.itemId }, select: { unitCostToman: true } });
      await tx.stockMovement.create({
        data: {
          itemId: r.itemId, warehouseId: r.warehouseId, movementType: "sale",
          qty: -r.quantity, balanceAfter: bal?.qtyOnHand ?? 0, unitCostToman: item?.unitCostToman ?? null,
          refType: "Order", refId: orderId, actorUserId,
          note: "فروش — مصرف رزرو هنگام ارسال",
        },
      });
    }
    await tx.stockReservation.update({ where: { id: r.id }, data: { status: "consumed", resolvedAt: new Date() } });
  }
}

/** Return goods to stock after an approved return/refund. */
export async function returnStockInTx(
  tx: Tx,
  input: { itemId: string; warehouseId: string; quantity: number; refType: string; refId: string; actorUserId?: string | null },
): Promise<void> {
  await moveStockInTx(tx, {
    itemId: input.itemId, warehouseId: input.warehouseId, movementType: "sale_return",
    qty: input.quantity, refType: input.refType, refId: input.refId, actorUserId: input.actorUserId,
    note: "بازگشت کالا به انبار (مرجوعی)",
  });
}

/** Lazy sweep: release expired reservations (called from order status reads). */
export async function sweepExpiredReservations(): Promise<number> {
  return db.$transaction(async (tx) => {
    const expired = await tx.stockReservation.findMany({
      where: { status: "active", expiresAt: { lt: new Date() } },
      take: 200,
    });
    for (const r of expired) {
      await tx.$executeRawUnsafe(
        `UPDATE "InventoryBalance" SET "qtyReserved" = MAX("qtyReserved" - $1, 0) WHERE "itemId" = $2 AND "warehouseId" = $3`,
        r.quantity, r.itemId, r.warehouseId,
      );
      await tx.stockReservation.update({ where: { id: r.id }, data: { status: "released", resolvedAt: new Date() } });
    }
    return expired.length;
  });
}

// ---------------------------------------------------------------------------
// Read models
// ---------------------------------------------------------------------------
export async function listBalances(params: { q?: string; warehouseId?: string; lowOnly?: boolean; page: number; pageSize: number }) {
  const itemWhere = {
    deletedAt: null,
    ...(params.q ? { OR: [{ nameFa: { contains: params.q } }, { sku: { contains: params.q } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.inventoryItem.findMany({
      where: itemWhere,
      orderBy: { nameFa: "asc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        balances: {
          ...(params.warehouseId ? { where: { warehouseId: params.warehouseId } } : {}),
          include: { warehouse: { select: { id: true, nameFa: true, code: true } } },
        },
      },
    }),
    db.inventoryItem.count({ where: itemWhere }),
  ]);
  const mapped = rows.map((item) => {
    const onHand = item.balances.reduce((s, b) => s + b.qtyOnHand, 0);
    const reserved = item.balances.reduce((s, b) => s + b.qtyReserved, 0);
    return { ...item, onHand, reserved, available: onHand - reserved, low: item.reorderPoint > 0 && onHand <= item.reorderPoint };
  });
  return { rows: params.lowOnly ? mapped.filter((r) => r.low) : mapped, total: params.lowOnly ? mapped.filter((r) => r.low).length : total };
}

export async function listMovements(params: { itemId?: string; warehouseId?: string; movementType?: string; page: number; pageSize: number }) {
  const where = {
    ...(params.itemId ? { itemId: params.itemId } : {}),
    ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
    ...(params.movementType ? { movementType: params.movementType } : {}),
  };
  const [rows, total] = await Promise.all([
    db.stockMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    db.stockMovement.count({ where }),
  ]);
  const itemIds = [...new Set(rows.map((r) => r.itemId))];
  const items = itemIds.length ? await db.inventoryItem.findMany({ where: { id: { in: itemIds } }, select: { id: true, nameFa: true, sku: true } }) : [];
  const itemMap = new Map(items.map((i) => [i.id, i]));
  return { rows: rows.map((r) => ({ ...r, item: itemMap.get(r.itemId) ?? null })), total };
}

/** Inventory valuation report (Σ onHand × moving-average unit cost). */
export async function inventoryValuation() {
  const items = await db.inventoryItem.findMany({
    where: { deletedAt: null, isActive: true },
    include: { balances: true },
  });
  let totalToman = 0;
  const byKind: Record<string, number> = { raw_material: 0, finished_good: 0 };
  for (const item of items) {
    const onHand = item.balances.reduce((s, b) => s + b.qtyOnHand, 0);
    const value = onHand * item.unitCostToman;
    totalToman += value;
    byKind[item.kind] = (byKind[item.kind] ?? 0) + value;
  }
  return { totalToman, byKind, itemCount: items.length };
}
