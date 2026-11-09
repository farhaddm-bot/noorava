/**
 * Production validators (zod, strict) — Stage 4 §3.
 */
import { z } from "zod";
import { normalizeFaDigits } from "@/lib/jalali";

export const WORK_ORDER_STATUSES = ["planned", "released", "in_progress", "quality_hold", "completed", "cancelled"] as const;
export const WORK_ORDER_WORKFLOW = {
  planned: ["released", "cancelled"],
  released: ["in_progress", "cancelled"],
  in_progress: ["quality_hold", "completed", "cancelled"],
  quality_hold: ["in_progress", "cancelled"],
  completed: [],
  cancelled: [],
} as const;

export const TASK_STATUSES = ["assigned", "in_progress", "submitted", "approved", "rejected", "cancelled"] as const;
export const TASK_WORKFLOW = {
  assigned: ["in_progress", "cancelled"],
  in_progress: ["submitted", "cancelled"],
  submitted: ["approved", "rejected"],
  approved: [],
  rejected: ["in_progress", "cancelled"],
  cancelled: [],
} as const;

const dateFromString = z.string().transform((s, ctx) => {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    ctx.addIssue({ code: "custom", message: "invalid date" });
    return z.NEVER;
  }
  return d;
});

const intFrom = z.union([z.string(), z.number()]).transform((v) => Number(normalizeFaDigits(String(v))))
  .refine((n) => Number.isInteger(n), "must be an integer");

export const workshopCreateSchema = z.object({
  nameFa: z.string().min(2).max(200),
  location: z.string().max(300).optional(),
  capacity: intFrom.refine((n) => n >= 1, "capacity >= 1").optional(),
  notes: z.string().max(1000).optional(),
});

export const workOrderCreateSchema = z.object({
  titleFa: z.string().min(3).max(200),
  productId: z.string().min(10).optional(),
  workshopId: z.string().min(10).optional(),
  targetQty: intFrom.refine((n) => n >= 1 && n <= 100000, "1..100000"),
  dueOn: dateFromString.optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  notes: z.string().max(1000).optional(),
});

export const workOrderTransitionSchema = z.object({
  to: z.enum(WORK_ORDER_STATUSES),
  note: z.string().max(500).optional(),
});

export const consumeMaterialsSchema = z.object({
  lines: z.array(z.object({
    itemId: z.string().min(10),
    quantity: intFrom.refine((n) => n >= 1, "qty >= 1"),
  })).min(1).max(50),
});

export const taskCreateSchema = z.object({
  workOrderId: z.string().min(10),
  producerId: z.string().min(10),
  productId: z.string().min(10).optional(),
  quantity: intFrom.refine((n) => n >= 1 && n <= 100000, "1..100000"),
  instructions: z.string().max(2000).optional(),
  dueOn: dateFromString.optional(),
});

export const taskReviewSchema = z.object({
  action: z.enum(["approve", "reject", "cancel"]),
  approvedQty: intFrom.optional(),
  reviewNote: z.string().max(1000).optional(),
});

export const inspectionSchema = z.object({
  workOrderId: z.string().min(10).optional(),
  taskId: z.string().min(10).optional(),
  result: z.enum(["pass", "fail", "rework"]),
  passedQty: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  rejectedQty: intFrom.refine((n) => n >= 0, ">= 0").optional(),
  findings: z.string().max(1000).optional(),
});

export const finishedGoodsSchema = z.object({
  quantity: intFrom.refine((n) => n >= 1, "qty >= 1"),
  productId: z.string().min(10).optional(),
});

export function zodIssues(err: z.ZodError) {
  return err.issues.slice(0, 10).map((i) => ({ field: i.path.join("."), rule: i.message }));
}
