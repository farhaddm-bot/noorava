/**
 * Stage 2 boundary validators — zod strict schemas.
 */
import { z } from "zod";
import { normalizeFaDigits } from "@/lib/jalali";

const phoneOptional = z
  .string()
  .transform((v) => normalizeFaDigits(v).replace(/[\s-]/g, ""))
  .refine((v) => /^09\d{9}$/.test(v), { message: "شماره موبایل باید به شکل 09xxxxxxxxx باشد" })
  .or(z.literal(""));

export const personCreateSchema = z.strictObject({
  firstName: z.string().trim().min(2, "نام حداقل ۲ نویسه").max(60),
  lastName: z.string().trim().min(2, "نام خانوادگی حداقل ۲ نویسه").max(60),
  nationalId: z.string().trim().regex(/^\d{10}$/, "کد ملی ۱۰ رقمی").optional(),
  phone: phoneOptional.optional(),
  email: z.string().trim().toLowerCase().pipe(z.email({ message: "ایمیل معتبر نیست" })).optional(),
  address: z.string().trim().max(500).optional(),
  birthDate: z.string().date().optional(),
  preferredChannel: z.string().trim().max(40).optional(),
  registrationSource: z.string().trim().max(40).optional(),
  relations: z.array(z.string().trim().max(40)).max(8).optional(),
  tags: z.array(z.string().trim().min(2).max(40)).max(10).optional(),
});

export const personUpdateSchema = personCreateSchema.partial().extend(
  z.strictObject({
    verificationStatus: z.enum(["unverified", "pending", "verified", "failed"]).optional(),
    status: z.enum(["active", "inactive", "archived"]).optional(),
  }).partial().shape,
);

export const mergeSchema = z.strictObject({
  mergedId: z.string().min(5),
  reason: z.string().trim().min(5, "دلیل ادغام الزامی است").max(500),
});

export const tagSchema = z.strictObject({ tag: z.string().trim().min(2).max(40) });
export const relationSchema = z.strictObject({ kind: z.string().trim().min(2).max(40), note: z.string().trim().max(300).optional() });
export const personRelationshipSchema = z.strictObject({ toPersonId: z.string().min(5), kind: z.string().trim().min(2).max(40), note: z.string().trim().max(300).optional() });
export const consentSchema = z.strictObject({ kind: z.string().trim().min(2).max(40), granted: z.boolean(), note: z.string().trim().max(300).optional() });
export const interactionSchema = z.strictObject({
  kind: z.enum(["note", "call", "sms", "email", "visit", "meeting"]),
  summary: z.string().trim().min(2).max(2000),
  caseId: z.string().optional(),
  isInternal: z.boolean().optional(),
  occurredAt: z.string().datetime().optional(),
});

export const householdCreateSchema = z.strictObject({
  nameFa: z.string().trim().max(150).optional(),
  address: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(1000).optional(),
  headPersonId: z.string().optional(),
});
export const householdUpdateSchema = householdCreateSchema.partial();
export const householdMemberSchema = z.strictObject({
  personId: z.string().min(5),
  relation: z.string().trim().min(2).max(40),
  isHead: z.boolean().default(false),
});
export const householdMemberUpdateSchema = z.strictObject({ relation: z.string().trim().min(2).max(40), isHead: z.boolean() });

export const beneficiaryCreateSchema = z.strictObject({
  personId: z.string().optional(),
  newPerson: z
    .strictObject({
      firstName: z.string().trim().min(2).max(60),
      lastName: z.string().trim().min(2).max(60),
      nationalId: z.string().trim().regex(/^\d{10}$/).optional(),
      phone: phoneOptional.optional(),
      email: z.string().trim().toLowerCase().pipe(z.email()).optional(),
      address: z.string().trim().max(500).optional(),
    })
    .optional(),
  employmentStatus: z.string().trim().max(40).optional(),
  employerName: z.string().trim().max(120).optional(),
  monthlyIncomeToman: z.number().int().min(0).max(9_999_999_999).optional(),
  monthlyExpenseToman: z.number().int().min(0).max(9_999_999_999).optional(),
  housingStatus: z.string().trim().max(40).optional(),
  housingNotes: z.string().trim().max(500).optional(),
  educationLevel: z.string().trim().max(40).optional(),
  educationNotes: z.string().trim().max(500).optional(),
  healthStatus: z.string().trim().max(200).optional(),
  healthNotes: z.string().trim().max(2000).optional(),
  socialCircumstances: z.string().trim().max(2000).optional(),
  economicCircumstances: z.string().trim().max(2000).optional(),
  skills: z.string().trim().max(1000).optional(),
  existingSupportSources: z.string().trim().max(1000).optional(),
  needsSummary: z.string().trim().max(2000).optional(),
  caseWorkerDefaultId: z.string().optional(),
  householdId: z.string().optional(),
});

export const beneficiaryUpdateSchema = beneficiaryCreateSchema.partial().omit({ personId: true, newPerson: true }).extend(
  z.strictObject({ version: z.number().int().min(1) }).shape,
);

export const beneficiaryTransitionSchema = z.strictObject({
  toStatus: z.enum(["registered", "pending_verification", "under_assessment", "approved", "active", "suspended", "closed", "rejected"]),
  reason: z.string().trim().max(500).optional(),
});

export const caseCreateSchema = z.strictObject({
  beneficiaryId: z.string().min(5),
  categoryCode: z.string().trim().min(2).max(40),
  title: z.string().trim().min(3, "عنوان الزامی است").max(200),
  description: z.string().trim().min(5, "شرح الزامی است").max(5000),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  requestedAmountToman: z.number().int().min(0).max(9_999_999_999).optional(),
  estimatedCostToman: z.number().int().min(0).max(9_999_999_999).optional(),
  assignedSocialWorkerId: z.string().optional(),
  relatedCampaignId: z.string().optional(),
});

export const caseUpdateSchema = caseCreateSchema.partial().omit({ beneficiaryId: true, categoryCode: true, relatedCampaignId: true }).extend(
  z.strictObject({ version: z.number().int().min(1) }).shape,
);

export const caseTransitionSchema = z.strictObject({
  toStatus: z.enum(["registered", "initial_review", "social_assessment", "document_verification", "financial_evaluation", "awaiting_approval", "approved", "funding", "in_delivery", "follow_up", "suspended", "returned", "closed", "rejected"]),
  reason: z.string().trim().max(500).optional(),
});

export const caseAssignSchema = z.strictObject({ socialWorkerId: z.string().min(5), isPrimary: z.boolean().default(false) });
export const assessmentSchema = z.strictObject({
  kind: z.enum(["social", "document", "financial"]),
  needsSummary: z.string().trim().max(5000).optional(),
  recommendation: z.string().trim().max(2000).optional(),
  result: z.enum(["pass", "fail", "unclear"]).optional(),
});
export const approvalSchema = z.strictObject({ decision: z.enum(["approved", "rejected"]), note: z.string().trim().max(1000).optional() });
export const taskSchema = z.strictObject({
  title: z.string().trim().min(2).max(200),
  kind: z.enum(["follow_up", "visit", "document", "other"]).default("follow_up"),
  dueAt: z.string().datetime(),
  assignedToId: z.string().optional(),
});
export const assistanceSchema = z.strictObject({
  kind: z.enum(["cash", "goods", "service"]),
  description: z.string().trim().max(1000).optional(),
  amountToman: z.number().int().min(0).max(9_999_999_999).optional(),
});
export const documentMetaSchema = z.strictObject({ kind: z.enum(["identity", "medical", "financial", "assessment", "contract", "receipt", "other"]) });
export const updateRequestSchema = z.strictObject({
  payload: z.strictObject({
    phone: phoneOptional.optional(),
    email: z.string().trim().toLowerCase().pipe(z.email()).optional(),
    address: z.string().trim().max(500).optional(),
    preferredChannel: z.string().trim().max(40).optional(),
  }),
  note: z.string().trim().max(500).optional(),
});

export function zodIssues(err: z.ZodError): Array<{ field: string; rule: string; expected?: string | number }> {
  return err.issues.map((i) => ({
    field: i.path.join(".") || "body",
    rule: i.code,
    expected: typeof i.message === "string" ? i.message : undefined,
  }));
}
