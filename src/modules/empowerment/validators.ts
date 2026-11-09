/**
 * Empowerment validators (zod, strict) — Stage 4 §1–2.
 * Persian-digit normalization mirrors the Stage 2/3 validator conventions.
 */
import { z } from "zod";
import { normalizeFaDigits } from "@/lib/jalali";

export const PROGRAM_CATEGORIES = [
  "vocational_training", "handicrafts", "home_production",
  "employment", "entrepreneurship", "equipment_support", "business_development",
] as const;

export const PROGRAM_STATUSES = ["draft", "active", "paused", "completed", "cancelled", "archived"] as const;

/** Fixed lifecycle: draft → active ⇄ paused → completed | cancelled → archived. */
export const PROGRAM_WORKFLOW = {
  draft: ["active", "cancelled"],
  active: ["paused", "completed", "cancelled"],
  paused: ["active", "completed", "cancelled"],
  completed: ["archived"],
  cancelled: ["archived"],
  archived: [],
} as const;

export const ENROLLMENT_STATUSES = ["enrolled", "active", "completed", "dropped", "expelled"] as const;
export const EMPLOYMENT_OUTCOMES = ["none", "referred", "interviewed", "employed", "self_employed"] as const;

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

export const programCreateSchema = z.object({
  titleFa: z.string().min(3).max(200),
  descriptionFa: z.string().min(10).max(4000),
  category: z.enum(PROGRAM_CATEGORIES),
  objectives: z.string().max(2000).optional(),
  targetAudience: z.string().max(500).optional(),
  eligibilityCriteria: z.string().max(1000).optional(),
  startDate: dateFromString,
  endDate: dateFromString,
  capacity: intFrom.refine((n) => n >= 1 && n <= 1000, "capacity 1..1000"),
  budgetToman: intFrom.refine((n) => n >= 0, "budget >= 0").optional(),
  trainers: z.array(z.object({
    nameFa: z.string().min(2).max(120),
    fieldFa: z.string().max(120).optional(),
    note: z.string().max(500).optional(),
  })).max(20).optional(),
});

export const programUpdateSchema = programCreateSchema.partial();

export const programTransitionSchema = z.object({
  to: z.enum(PROGRAM_STATUSES),
  note: z.string().max(500).optional(),
});

export const enrollmentCreateSchema = z.object({
  programId: z.string().min(10),
  beneficiaryId: z.string().min(10),
  notes: z.string().max(1000).optional(),
});

export const enrollmentUpdateSchema = z.object({
  status: z.enum(ENROLLMENT_STATUSES).optional(),
  progressPercent: intFrom.refine((n) => n >= 0 && n <= 100, "0..100").optional(),
  employmentOutcome: z.enum(EMPLOYMENT_OUTCOMES).optional(),
  employmentNotes: z.string().max(1000).optional(),
  productionCapability: z.string().max(1000).optional(),
  notes: z.string().max(1000).optional(),
  droppedReason: z.string().max(500).optional(),
});

export const attendanceSchema = z.object({
  sessionOn: dateFromString,
  status: z.enum(["present", "absent", "excused", "late"]),
  note: z.string().max(500).optional(),
});

export const skillSchema = z.object({
  skill: z.string().min(2).max(120),
  level: z.enum(["basic", "intermediate", "advanced"]).optional(),
});

export const assessmentSchema = z.object({
  kind: z.enum(["entry", "midterm", "final", "practical"]),
  title: z.string().min(2).max(200),
  score: intFrom.optional(),
  maxScore: intFrom.optional(),
  result: z.enum(["pending", "pass", "fail"]).optional(),
  notes: z.string().max(1000).optional(),
});

export const followUpSchema = z.object({
  dueOn: dateFromString,
  note: z.string().min(2).max(1000),
});

export const followUpDoneSchema = z.object({
  outcome: z.string().min(2).max(1000),
});

/** Collect zod issues into the standard field-issue list (API_SPEC §5). */
export function zodIssues(err: z.ZodError) {
  return err.issues.slice(0, 10).map((i) => ({ field: i.path.join("."), rule: i.message }));
}
