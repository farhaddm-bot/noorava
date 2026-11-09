/**
 * Shop validators & lifecycle maps (Stage 4 §6–7).
 */
import { z } from "zod";
import { normalizeFaDigits } from "@/lib/jalali";

export const PRODUCT_KINDS = ["physical", "handmade", "made_to_order", "limited_stock"] as const;
export const PRODUCT_STATUSES = ["draft", "published", "archived"] as const;

/** The owner's 12-state order lifecycle. */
export const ORDER_STATUSES = [
  "pending_payment", "paid", "processing", "preparing", "ready_to_ship", "shipped",
  "delivered", "completed", "cancelled", "return_requested", "returned", "refunded",
] as const;

/** Validated transitions — partial fulfillment happens on OrderItem rows. */
export const ORDER_WORKFLOW = {
  pending_payment: ["paid", "cancelled"],
  paid: ["processing", "cancelled"],
  processing: ["preparing", "cancelled"],
  preparing: ["ready_to_ship", "cancelled"],
  ready_to_ship: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["completed", "return_requested"],
  completed: [],
  cancelled: [],
  return_requested: ["returned", "delivered"], // delivered = return rejected (handled in service)
  returned: ["refunded"],
  refunded: [],
} as const;

const intFrom = z.union([z.string(), z.number()]).transform((v) => Number(normalizeFaDigits(String(v))))
  .refine((n) => Number.isInteger(n), "must be an integer");

export const checkoutSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(10),
    variantId: z.string().min(10).optional(),
    quantity: intFrom.refine((n) => n >= 1 && n <= 99, "1..99"),
  })).min(1).max(50),
  shippingMethodCode: z.string().min(2).max(40),
  contactName: z.string().min(2).max(120),
  contactPhone: z.string().transform((s) => normalizeFaDigits(s.replace(/[\s-]/g, ""))).refine((s) => /^09\d{9}$/.test(s), "invalid Iranian mobile"),
  province: z.string().min(2).max(60),
  city: z.string().min(2).max(60),
  postalCode: z.string().max(20).optional(),
  addressLine: z.string().min(5).max(500),
  customerNote: z.string().max(1000).optional(),
  guest: z.object({ email: z.string().email().max(160).optional() }).optional(),
});

export const orderTransitionSchema = z.object({
  to: z.enum(ORDER_STATUSES),
  note: z.string().max(500).optional(),
});

export const returnRequestSchema = z.object({
  lines: z.array(z.object({
    orderItemId: z.string().min(10),
    quantity: intFrom.refine((n) => n >= 1, ">= 1"),
  })).min(1).max(50),
  reason: z.string().min(3).max(1000),
});

export const returnActionSchema = z.object({
  action: z.enum(["approve", "reject", "receive", "refund"]),
  note: z.string().max(1000).optional(),
  gatewayReference: z.string().max(100).optional(),
});

export const productCreateSchema = z.object({
  nameFa: z.string().min(2).max(200),
  slug: z.string().max(90).optional(),
  sku: z.string().max(60).optional(),
  descriptionFa: z.string().max(4000).optional(),
  storyFa: z.string().max(4000).optional(),
  categoryId: z.string().min(10),
  kind: z.enum(PRODUCT_KINDS).optional(),
  producerId: z.string().min(10).optional(),
  priceToman: intFrom.refine((n) => n >= 0, "price >= 0"),
  compareAtPriceToman: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  costToman: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  weightGrams: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  dimensions: z.object({
    lengthCm: intFrom.optional(), widthCm: intFrom.optional(), heightCm: intFrom.optional(),
  }).optional(),
  shippingNotes: z.string().max(500).optional(),
  specs: z.array(z.object({ key: z.string().min(1).max(80), value: z.string().max(200) })).max(30).optional(),
  images: z.array(z.string().max(300)).max(10).optional(),
  variants: z.array(z.object({
    nameFa: z.string().min(1).max(120),
    sku: z.string().min(2).max(60),
    priceDeltaToman: intFrom.optional(),
    weightGrams: intFrom.optional(),
  })).max(20).optional(),
  bundleComponentIds: z.array(z.object({ productId: z.string().min(10), quantity: intFrom.refine((n) => n >= 1, ">= 1") })).max(20).optional(),
  bulkPricing: z.array(z.object({ minQty: intFrom.refine((n) => n >= 2, ">= 2"), unitPriceToman: intFrom.refine((n) => n >= 0, ">= 0") })).max(10).optional(),
  leadTimeDays: intFrom.refine((n) => n >= 1 && n <= 365, "1..365").optional(),
});

export const productUpdateSchema = productCreateSchema.partial();

export const categorySchema = z.object({
  nameFa: z.string().min(2).max(120),
  slug: z.string().max(90).optional(),
  description: z.string().max(500).optional(),
  sortOrder: intFrom.optional(),
});

export const categoryUpdateSchema = z.object({
  nameFa: z.string().min(2).max(120).optional(),
  description: z.string().max(500).optional(),
  sortOrder: intFrom.optional(),
  isActive: z.boolean().optional(),
});

export const shippingMethodSchema = z.object({
  code: z.string().min(2).max(40),
  nameFa: z.string().min(2).max(120),
  provider: z.enum(["manual", "post", "tipax", "other"]).optional(),
  baseCostToman: intFrom.refine((n) => n >= 0, ">= 0"),
  perKgCostToman: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  freeOverToman: intFrom.refine((n) => n >= 0, ">= 0").optional(),
});

export const shipmentCreateSchema = z.object({
  methodId: z.string().min(10).optional(),
  notes: z.string().max(500).optional(),
});

export const shipmentTransitionSchema = z.object({
  to: z.enum(["created", "label_printed", "in_transit", "delivered", "failed", "returned"]),
  note: z.string().max(500).optional(),
});

export const revenuePolicySchema = z.object({
  nameFa: z.string().min(3).max(200),
  scopeType: z.enum(["global", "category", "product", "producer"]),
  categoryId: z.string().min(10).optional(),
  productId: z.string().min(10).optional(),
  producerId: z.string().min(10).optional(),
  calcBasis: z.enum(["selling_price"]).optional(),
  lines: z.array(z.object({
    key: z.enum(["producer", "foundation", "production_expense", "other"]),
    labelFa: z.string().min(2).max(120),
    percent: z.number().refine((n) => n > 0 && n <= 100, "(0,100]"),
  })).min(1).max(10),
  note: z.string().max(500).optional(),
});

export const entitlementTransitionSchema = z.object({
  to: z.enum(["approved", "payable", "reversed", "adjusted"]),
  note: z.string().max(500).optional(),
});

export const payoutCreateSchema = z.object({
  producerId: z.string().min(10),
  entitlementIds: z.array(z.string().min(10)).min(1).max(100),
  method: z.enum(["bank_transfer", "cash", "other"]).optional(),
  note: z.string().max(500).optional(),
});

export const payoutActionSchema = z.object({
  action: z.enum(["approve", "pay", "cancel"]),
  reference: z.string().max(100).optional(),
  reason: z.string().max(500).optional(),
});

export const producerCreateSchema = z.object({
  personId: z.string().min(10),
  beneficiaryId: z.string().min(10).optional(),
  workshopId: z.string().min(10).optional(),
  skills: z.string().max(1000).optional(),
  bio: z.string().max(2000).optional(),
  contractNotes: z.string().max(2000).optional(),
  status: z.enum(["active", "inactive", "suspended"]).optional(),
});

export const producerUpdateSchema = producerCreateSchema.partial().omit({ personId: true });

export const stockOperationSchema = z.object({
  type: z.enum(["receipt", "issue", "transfer", "adjustment"]),
  warehouseId: z.string().min(10),
  targetWarehouseId: z.string().min(10).optional(),
  note: z.string().max(500).optional(),
  lines: z.array(z.object({
    itemId: z.string().min(10),
    quantity: intFrom,
    unitCostToman: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  })).min(1).max(100),
});

export const warehouseSchema = z.object({
  code: z.string().min(2).max(40),
  nameFa: z.string().min(2).max(200),
  location: z.string().max(300).optional(),
});

export const producerTaskActionSchema = z.object({
  action: z.enum(["progress", "start", "submit"]),
  progressPercent: intFrom.refine((n) => n >= 0 && n <= 100, "0..100").optional(),
  completedQty: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  note: z.string().max(1000).optional(),
});

export function zodIssues(err: z.ZodError) {
  return err.issues.slice(0, 10).map((i) => ({ field: i.path.join("."), rule: i.message }));
}
