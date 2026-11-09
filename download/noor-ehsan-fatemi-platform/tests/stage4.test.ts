/**
 * Stage 4 unit tests — empowerment, production, commerce, inventory, revenue.
 * Mirrors the stage1-3 conventions (bun test, services import via @/ paths).
 */
import { describe, expect, test } from "bun:test";
import { ORDER_STATUSES, ORDER_WORKFLOW, checkoutSchema, productCreateSchema, revenuePolicySchema, producerTaskActionSchema } from "@/modules/shop/validators";
import { PROGRAM_STATUSES, PROGRAM_WORKFLOW, ENROLLMENT_STATUSES } from "@/modules/empowerment/validators";
import { WORK_ORDER_STATUSES, WORK_ORDER_WORKFLOW, TASK_STATUSES, TASK_WORKFLOW } from "@/modules/production/validators";
import { shippingCostFor } from "@/modules/shop/shipping.service";
import { nextOrderNo, nextProductNo, nextPolicyNo, nextPayoutNo, nextStockOpNo, nextProgramNo, nextProducerNo } from "@/modules/codes";
import { MOVEMENT_TYPES } from "@/modules/shop/inventory.service";

// ---------------------------------------------------------------------------
// Order lifecycle (owner STAGE 4 §7 — 12 states + validated transitions)
// ---------------------------------------------------------------------------
describe("order lifecycle", () => {
  test("exposes exactly the 12 mandated states", () => {
    expect(ORDER_STATUSES).toEqual([
      "pending_payment", "paid", "processing", "preparing", "ready_to_ship", "shipped",
      "delivered", "completed", "cancelled", "return_requested", "returned", "refunded",
    ]);
  });

  test("happy path: pending_payment → paid → … → completed", () => {
    expect(ORDER_WORKFLOW.pending_payment).toContain("paid");
    expect(ORDER_WORKFLOW.paid).toContain("processing");
    expect(ORDER_WORKFLOW.processing).toContain("preparing");
    expect(ORDER_WORKFLOW.preparing).toContain("ready_to_ship");
    expect(ORDER_WORKFLOW.ready_to_ship).toContain("shipped");
    expect(ORDER_WORKFLOW.shipped).toContain("delivered");
    expect(ORDER_WORKFLOW.delivered).toContain("completed");
  });

  test("terminal states have no exits", () => {
    expect(ORDER_WORKFLOW.completed).toEqual([]);
    expect(ORDER_WORKFLOW.cancelled).toEqual([]);
    expect(ORDER_WORKFLOW.refunded).toEqual([]);
  });

  test("invalid jumps are rejected by the map", () => {
    expect(ORDER_WORKFLOW.pending_payment).not.toContain("shipped");
    expect(ORDER_WORKFLOW.pending_payment).not.toContain("completed");
    expect(ORDER_WORKFLOW.delivered).not.toContain("shipped");
  });

  test("return branch: delivered → return_requested → returned → refunded", () => {
    expect(ORDER_WORKFLOW.delivered).toContain("return_requested");
    expect(ORDER_WORKFLOW.return_requested).toContain("returned");
    expect(ORDER_WORKFLOW.return_requested).toContain("delivered"); // reject-return restores
    expect(ORDER_WORKFLOW.returned).toContain("refunded");
  });

  test("cancel is possible while unfulfilled but not after shipment", () => {
    for (const s of ["pending_payment", "paid", "processing", "preparing", "ready_to_ship"]) {
      expect(ORDER_WORKFLOW[s as keyof typeof ORDER_WORKFLOW]).toContain("cancelled");
    }
    expect(ORDER_WORKFLOW.shipped).not.toContain("cancelled");
    expect(ORDER_WORKFLOW.delivered).not.toContain("cancelled");
  });
});

// ---------------------------------------------------------------------------
// Program & production lifecycles
// ---------------------------------------------------------------------------
describe("program lifecycle", () => {
  test("draft → active; archived only from terminal states", () => {
    expect(PROGRAM_WORKFLOW.draft).toContain("active");
    expect(PROGRAM_WORKFLOW.draft).not.toContain("archived");
    expect(PROGRAM_WORKFLOW.completed).toEqual(["archived"]);
    expect(PROGRAM_WORKFLOW.archived).toEqual([]);
  });
  test("statuses cover the documented set", () => {
    expect(PROGRAM_STATUSES).toEqual(["draft", "active", "paused", "completed", "cancelled", "archived"]);
    expect(ENROLLMENT_STATUSES).toEqual(["enrolled", "active", "completed", "dropped", "expelled"]);
  });
});

describe("production lifecycle", () => {
  test("work order map forbids completing from planned", () => {
    expect(WORK_ORDER_WORKFLOW.planned).not.toContain("completed");
    expect(WORK_ORDER_WORKFLOW.in_progress).toContain("quality_hold");
    expect(WORK_ORDER_WORKFLOW.quality_hold).toContain("in_progress");
    expect(WORK_ORDER_STATUSES).toContain("quality_hold");
  });
  test("task map: submitted → approved|rejected only", () => {
    expect(TASK_WORKFLOW.submitted).toEqual(["approved", "rejected"]);
    expect(TASK_WORKFLOW.approved).toEqual([]);
    expect(TASK_STATUSES).toEqual(["assigned", "in_progress", "submitted", "approved", "rejected", "cancelled"]);
  });
});

// ---------------------------------------------------------------------------
// Shipping cost calculation (§9 — server-side only)
// ---------------------------------------------------------------------------
describe("shipping cost", () => {
  const post = { baseCostToman: 65_000, perKgCostToman: 15_000, freeOverToman: null };
  const free = { baseCostToman: 65_000, perKgCostToman: 15_000, freeOverToman: 5_000_000 };

  test("base cost for sub-1kg", () => {
    expect(shippingCostFor(post, 400_000, 500)).toBe(65_000);
  });
  test("per-kg adds ceil(kg)-1 increments", () => {
    expect(shippingCostFor(post, 400_000, 1500)).toBe(80_000); // ceil(1.5)=2 → +1
    expect(shippingCostFor(post, 400_000, 2600)).toBe(95_000); // ceil(2.6)=3 → +2
  });
  test("free threshold overrides", () => {
    expect(shippingCostFor(free, 6_000_000, 3000)).toBe(0);
    expect(shippingCostFor(free, 4_999_999, 3000)).toBe(95_000);
  });
});

// ---------------------------------------------------------------------------
// Inventory movement kinds
// ---------------------------------------------------------------------------
describe("inventory movement kinds", () => {
  test("covers receipt/issue/transfer/sale/production", () => {
    for (const t of ["receipt", "issue", "transfer_in", "transfer_out", "adjustment", "sale", "sale_return", "production_consumption", "production_output"]) {
      expect(MOVEMENT_TYPES).toContain(t);
    }
  });
});

// ---------------------------------------------------------------------------
// Validators (Persian digits, checkout normalization)
// ---------------------------------------------------------------------------
describe("shop validators", () => {
  test("checkout normalizes Persian digits in phone", () => {
    const parsed = checkoutSchema.safeParse({
      items: [{ productId: "cm-aaaaaaaaaaaa", quantity: "۲" }],
      shippingMethodCode: "post",
      contactName: "مشتری آزمایشی",
      contactPhone: "۰۹۱۲۳۴۵۶۷۸۹",
      province: "تهران",
      city: "تهران",
      addressLine: "خیابان آزمایشی پلاک ۱",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.items[0]?.quantity).toBe(2);
  });

  test("checkout rejects invalid phone", () => {
    const parsed = checkoutSchema.safeParse({
      items: [{ productId: "cm-aaaaaaaaaaaa", quantity: 1 }],
      shippingMethodCode: "post",
      contactName: "مشتری",
      contactPhone: "12345",
      province: "تهران", city: "تهران", addressLine: "آدرس آزمایشی",
    });
    expect(parsed.success).toBe(false);
  });

  test("checkout rejects 100 items per line", () => {
    const parsed = checkoutSchema.safeParse({
      items: [{ productId: "cm-aaaaaaaaaaaa", quantity: 100 }],
      shippingMethodCode: "post",
      contactName: "مشتری", contactPhone: "09123456789",
      province: "تهران", city: "تهران", addressLine: "آدرس آزمایشی",
    });
    expect(parsed.success).toBe(false);
  });

  test("product schema rejects negative price", () => {
    const parsed = productCreateSchema.safeParse({ nameFa: "x", categoryId: "cm-aaaaaaaaaaaa", priceToman: -5 });
    expect(parsed.success).toBe(false);
  });

  test("revenue policy schema accepts only known line keys", () => {
    const ok = revenuePolicySchema.safeParse({
      nameFa: "سیاست آزمایشی", scopeType: "global",
      lines: [
        { key: "producer", labelFa: "سهم تولیدگر", percent: 60 },
        { key: "foundation", labelFa: "سهم خیریه", percent: 40 },
      ],
    });
    expect(ok.success).toBe(true);
    const bad = revenuePolicySchema.safeParse({
      nameFa: "سیاست آزمایشی", scopeType: "global",
      lines: [{ key: "hacker", labelFa: "؟", percent: 100 }],
    });
    expect(bad.success).toBe(false);
  });

  test("producer task action schema", () => {
    expect(producerTaskActionSchema.safeParse({ action: "progress", progressPercent: 55 }).success).toBe(true);
    expect(producerTaskActionSchema.safeParse({ action: "progress", progressPercent: 155 }).success).toBe(false);
    expect(producerTaskActionSchema.safeParse({ action: "delete" }).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Business code generators (9-series seed continues after demo fixtures)
// ---------------------------------------------------------------------------
describe("stage 4 code generators", () => {
  test("order codes follow SO-{jy}-#####", async () => {
    expect(await nextOrderNo()).toMatch(/^SO-\d{4}-\d{5}$/);
  });
  test("product codes follow PRD-{jy}-#####", async () => {
    expect(await nextProductNo()).toMatch(/^PRD-\d{4}-\d{5}$/);
  });
  test("policy/payout/stock-op/program/producer code shapes", async () => {
    expect(await nextPolicyNo()).toMatch(/^RSP-\d{4}$/);
    expect(await nextPayoutNo()).toMatch(/^PYT-\d{4}-\d{4}$/);
    expect(await nextStockOpNo()).toMatch(/^STO-\d{4}-\d{5}$/);
    expect(await nextProgramNo()).toMatch(/^PRG-\d{4}-\d{3}$/);
    expect(await nextProducerNo()).toMatch(/^PRC-\d{4}$/);
  });
});
