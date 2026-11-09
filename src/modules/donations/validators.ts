/**
 * Stage 3 zod validators — strict, Persian-digit tolerant where relevant.
 */
import { z } from "zod";
import { normalizeFaDigits } from "@/lib/jalali";

const intAmount = z
  .union([z.number(), z.string()])
  .transform((v) => Number.parseInt(normalizeFaDigits(String(v)).replace(/[,\s٬]/g, ""), 10))
  .refine((n) => Number.isFinite(n), "not a number");

export const donationIntentSchema = z.object({
  amountToman: intAmount.refine((n) => n >= 10_000 && n <= 10_000_000_000, "out of range"),
  type: z.enum(["general", "case", "campaign"]),
  caseId: z.string().trim().min(10).optional(),
  campaignId: z.string().trim().min(10).optional(),
  isAnonymous: z.boolean().optional(),
  note: z.string().trim().max(500).optional(),
  guest: z
    .object({
      firstName: z.string().trim().min(1).max(60),
      lastName: z.string().trim().min(1).max(60),
      phone: z
        .string()
        .transform((v) => normalizeFaDigits(v).replace(/[\s-]/g, ""))
        .refine((v) => /^09\d{9}$/.test(v), "invalid phone"),
      email: z.string().trim().email().optional(),
    })
    .optional(),
});

export const officeDonationSchema = z.object({
  donorProfileId: z.string().trim().min(10).optional(),
  guest: z
    .object({
      firstName: z.string().trim().min(1).max(60),
      lastName: z.string().trim().min(1).max(60),
      phone: z
        .string()
        .transform((v) => normalizeFaDigits(v).replace(/[\s-]/g, ""))
        .refine((v) => /^09\d{9}$/.test(v), "invalid phone"),
      email: z.string().trim().email().optional(),
    })
    .optional(),
  type: z.enum(["general", "case", "campaign", "program", "corporate", "in_kind"]),
  caseId: z.string().trim().min(10).optional(),
  campaignId: z.string().trim().min(10).optional(),
  programId: z.string().trim().min(10).optional(),
  sponsorId: z.string().trim().min(10).optional(),
  channel: z.enum(["bank_transfer", "pos", "cash", "in_kind", "other"]),
  isAnonymous: z.boolean().optional(),
  amountToman: intAmount.optional(),
  inKindDescription: z.string().trim().max(500).optional(),
  inKindValueToman: intAmount.optional(),
  note: z.string().trim().max(500).optional(),
});

export const allocationCreateSchema = z.object({
  donationId: z.string().trim().min(10),
  targetType: z.enum(["case", "campaign", "program", "general_pool"]),
  amountToman: intAmount.refine((n) => n > 0, "must be positive"),
  caseId: z.string().trim().min(10).optional(),
  campaignId: z.string().trim().min(10).optional(),
  note: z.string().trim().max(300).optional(),
});

export const allocationReverseSchema = z.object({
  amountToman: intAmount.optional(),
  reason: z.string().trim().min(3).max(300),
});

export const campaignCreateSchema = z.object({
  titleFa: z.string().trim().min(3).max(120),
  descriptionFa: z.string().trim().min(10).max(4000),
  goalAmountToman: intAmount.refine((n) => n >= 1_000_000, "goal too small"),
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
  visibility: z.enum(["public", "private", "sponsors_only"]).optional(),
  targetAudience: z.string().trim().max(200).optional(),
  donationOptionsToman: z.array(intAmount.refine((n) => n > 0)).max(6).optional(),
  termsFa: z.string().trim().max(2000).optional(),
  caseIds: z.array(z.string().trim().min(10)).max(20).optional(),
});

export const campaignUpdateSchema = campaignCreateSchema.partial();

export const campaignActionSchema = z.object({
  action: z.enum(["submit", "approve", "reject", "pause", "resume", "complete", "cancel", "archive"]),
  note: z.string().trim().max(500).optional(),
});

export const refundProposeSchema = z.object({
  donationId: z.string().trim().min(10),
  amountToman: intAmount.refine((n) => n > 0, "must be positive"),
  reason: z.string().trim().min(3).max(500),
});

export const refundDecideSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(500).optional(),
});

export const planCreateSchema = z.object({
  amountToman: intAmount.refine((n) => n >= 100_000, "min 100,000"),
  frequency: z.enum(["daily", "weekly", "monthly"]),
  dayOfMonth: z.number().int().min(1).max(31).optional(),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  endOn: z.coerce.date().optional(),
  restriction: z.enum(["unrestricted", "case", "campaign"]).optional(),
  caseId: z.string().trim().min(10).optional(),
  campaignId: z.string().trim().min(10).optional(),
});

export const planUpdateSchema = z.object({
  amountToman: intAmount.refine((n) => n >= 100_000, "min 100,000").optional(),
  endOn: z.coerce.date().nullable().optional(),
});

export const planActionSchema = z.object({
  action: z.enum(["pause", "resume", "cancel"]),
  reason: z.string().trim().max(300).optional(),
});

export const donorUpdateSchema = z.object({
  status: z.enum(["active", "inactive", "archived"]).optional(),
  isAnonymousPublic: z.boolean().optional(),
  communicationPrefs: z.record(z.string(), z.unknown()).optional(),
  givingNotes: z.string().trim().max(1000).optional(),
});

export const donorInteractionSchema = z.object({
  kind: z.enum(["note", "call", "sms", "email", "visit", "meeting"]),
  summary: z.string().trim().min(2).max(1000),
  occurredAt: z.coerce.date().optional(),
});

export const segmentCreateSchema = z.object({
  nameFa: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
});

export const segmentMemberSchema = z.object({
  donorProfileId: z.string().trim().min(10),
});

export const sponsorCreateSchema = z.object({
  nameFa: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().max(120).optional(),
  legalType: z.string().trim().max(80).optional(),
  registrationNo: z.string().trim().max(40).optional(),
  economicCode: z.string().trim().max(40).optional(),
  legalNationalId: z.string().trim().max(20).optional(),
  website: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().email().optional(),
  address: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const sponsorUpdateSchema = sponsorCreateSchema.partial().extend({
  status: z.enum(["active", "suspended", "archived"]).optional(),
});

export const representativeSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  phone: z
    .string()
    .transform((v) => normalizeFaDigits(v).replace(/[\s-]/g, ""))
    .refine((v) => /^09\d{9}$/.test(v), "invalid phone"),
  email: z.string().trim().email().optional(),
  titleFa: z.string().trim().max(80).optional(),
  isPrimary: z.boolean().optional(),
});

export const contractCreateSchema = z.object({
  titleFa: z.string().trim().min(3).max(150),
  description: z.string().trim().max(1000).optional(),
  totalCommittedToman: intAmount.refine((n) => n > 0, "must be positive"),
  startsOn: z.coerce.date().optional(),
  endsOn: z.coerce.date().optional(),
  caseIds: z.array(z.string().trim().min(10)).max(20).optional(),
});

export const installmentsGenerateSchema = z.object({
  count: z.number().int().min(1).max(60),
  firstDueOn: z.coerce.date(),
});

export const notificationPrefsSchema = z.object({
  prefs: z.record(
    z.string(),
    z.object({
      in_app: z.boolean().optional(),
      sms: z.boolean().optional(),
      email: z.boolean().optional(),
    }),
  ),
});

export function zodIssues(err: z.ZodError) {
  return err.issues.slice(0, 10).map((i) => ({ field: i.path.join("."), rule: i.message }));
}
