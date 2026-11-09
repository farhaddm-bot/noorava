/**
 * Finance module validators (Stage 5) — zod schemas for the accounting console,
 * bank reconciliation, support disbursements and the transparency pipeline.
 * Money is integer Toman everywhere (never floats — DATA_MODEL §1).
 */
import { z } from "zod";

// Prevents prototype-pollution style keys and injection through labels.
const safeText = (max: number) => z.string().trim().min(1).max(max);

const intAmount = z
  .number()
  .int()
  .positive()
  .max(9_000_000_000_000); // < 2^63/1000 sanity ceiling; integer Toman

// --- Chart of accounts -------------------------------------------------------
export const ACCOUNT_CLASSIFICATIONS = ["asset", "liability", "equity", "income", "expense"] as const;
export const ACCOUNT_KINDS = [
  "bank", "cash", "gateway_clearing", "restricted_fund", "unrestricted_net_asset",
  "donation_income", "sales_revenue", "other_income", "expense_program",
  "expense_admin", "expense_fundraising", "producer_payable", "cost_of_goods",
  "contra_income", "equity_opening", "other",
] as const;

export const accountCreateSchema = z.object({
  code: z.string().trim().regex(/^[0-9]{3,8}$/, "کد حساب باید ۳ تا ۸ رقم باشد"),
  nameFa: safeText(120),
  classification: z.enum(ACCOUNT_CLASSIFICATIONS),
  normalSide: z.enum(["debit", "credit"]),
  kind: z.enum(ACCOUNT_KINDS),
  parentCode: z.string().trim().regex(/^[0-9]{3,8}$/).optional(),
  bankAccountId: z.string().optional(),
  description: z.string().trim().max(500).optional(),
});

export const accountUpdateSchema = z.object({
  nameFa: safeText(120).optional(),
  description: z.string().trim().max(500).optional(),
  status: z.enum(["active", "archived"]).optional(),
});

// --- Accounting periods ------------------------------------------------------
export const periodCreateSchema = z
  .object({
    nameFa: safeText(120),
    startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    endDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  })
  .refine((v) => new Date(v.startDate) < new Date(v.endDate), {
    message: "تاریخ پایان باید بعد از تاریخ شروع باشد",
    path: ["endDate"],
  });

// --- Financial transactions ---------------------------------------------------
export const TXN_KINDS = ["income", "expense", "transfer", "refund", "adjustment", "payment", "disbursement"] as const;
export const TXN_STATUSES = ["draft", "pending_approval", "approved", "posted", "rejected", "reversed"] as const;

export const txnLineSchema = z
  .object({
    accountCode: z.string().trim().regex(/^[0-9]{3,8}$/),
    debitToman: z.number().int().min(0).default(0),
    creditToman: z.number().int().min(0).default(0),
    memo: z.string().trim().max(300).optional(),
  })
  .refine((l) => (l.debitToman > 0) !== (l.creditToman > 0), {
    message: "هر سطر باید یا بدهکار یا بستانکار باشد (منحصراً)",
    path: ["debitToman"],
  });

export const txnCreateSchema = z
  .object({
    kind: z.enum(TXN_KINDS),
    date: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    description: safeText(500),
    amountToman: intAmount.optional(),
    sourceLabel: z.string().trim().max(200).optional(),
    destinationLabel: z.string().trim().max(200).optional(),
    category: z.string().trim().max(80).optional(),
    refType: z.string().trim().max(60).optional(),
    refId: z.string().trim().max(60).optional(),
    periodId: z.string().optional(),
    lines: z.array(txnLineSchema).min(2).max(30),
  })
  .refine((v) => v.lines.reduce((s, l) => s + l.debitToman, 0) === v.lines.reduce((s, l) => s + l.creditToman, 0), {
    message: "جمع بدهکار و بستانکار باید برابر باشد",
    path: ["lines"],
  })
  .refine((v) => v.lines.reduce((s, l) => s + l.debitToman, 0) > 0, {
    message: "مبلغ تراکنش باید بزرگ‌تر از صفر باشد",
    path: ["lines"],
  });

export const txnApproveSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(300).optional(),
});

export const txnListSchema = z.object({
  kind: z.enum(TXN_KINDS).optional(),
  status: z.string().optional(),
  accountId: z.string().optional(),
  q: z.string().trim().max(80).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

export const txnReverseSchema = z.object({
  reason: safeText(300),
});

// --- Bank accounts & statements ------------------------------------------------
export const bankAccountCreateSchema = z.object({
  labelFa: safeText(120),
  bankName: safeText(80),
  accountNumberMasked: z.string().trim().regex(/^[\*\d]{4,20}$/, "شماره حساب باید ماسک‌شده ذخیره شود (مثلاً ***4321)"),
  sheba: z.string().trim().regex(/^IR\d{24}$/).optional().or(z.literal("")),
  branchName: z.string().trim().max(120).optional(),
  openingBalanceToman: z.number().int().default(0),
});

/** Documented CSV format: date,amount,reference,description[,direction,external_id]
 *  date: YYYY-MM-DD (Gregorian; the bank export adapter converts) · amount:
 *  integer Toman, positive · direction: in|out (optional when amount is signed). */
export const statementImportSchema = z.object({
  csv: z.string().min(1).max(2_000_000),
  periodStart: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  periodEnd: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
});

export const statementMatchSchema = z.object({
  lineId: z.string().min(1),
  txnId: z.string().min(1),
});

export const statementIgnoreSchema = z.object({
  lineId: z.string().min(1),
  note: z.string().trim().max(300).optional(),
});

// --- Support disbursements ------------------------------------------------------
export const DISBURSEMENT_STATUSES = ["pending_approval", "approved", "paid", "failed", "cancelled", "reversed"] as const;
export const DISBURSEMENT_WORKFLOW: Record<string, string[]> = {
  pending_approval: ["approved", "cancelled", "failed"],
  approved: ["paid", "cancelled", "failed"],
  paid: [],
  failed: [],
  cancelled: [],
  reversed: [],
};

export const disbursementCreateSchema = z.object({
  caseId: z.string().min(1),
  assistanceId: z.string().optional(),
  amountToman: intAmount,
  installmentNo: z.number().int().min(1).max(60).default(1),
  installmentCount: z.number().int().min(1).max(60).optional(),
  scheduledDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  payeePersonId: z.string().optional(),
  paymentMethod: z.enum(["bank_transfer", "cash", "pos"]).default("bank_transfer"),
  bankAccountId: z.string().optional(),
  note: z.string().trim().max(300).optional(),
});

export const disbursementActionSchema = z.object({
  action: z.enum(["approve", "reject", "pay", "cancel"]),
  bankAccountId: z.string().optional(),
  referenceNo: z.string().trim().max(80).optional(),
  note: z.string().trim().max(300).optional(),
});

// --- Transparency pipeline -------------------------------------------------------
export const TRANSPARENCY_STATUSES = ["draft", "validated", "reviewed", "approved", "published", "archived"] as const;
export const TRANSPARENCY_WORKFLOW: Record<string, string> = {
  draft: "validated",
  validated: "reviewed",
  reviewed: "approved",
  approved: "published",
  published: "archived",
};

export const snapshotCreateSchema = z.object({
  titleFa: safeText(160),
  periodStart: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  periodEnd: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  scope: z
    .object({
      donationTotals: z.boolean().default(true),
      expenseTotals: z.boolean().default(true),
      campaigns: z.boolean().default(true),
      cases: z.boolean().default(true),
      incomeExpenseSummary: z.boolean().default(true),
      storeRevenue: z.boolean().default(true),
      transactionCount: z.boolean().default(true),
      financialStatements: z.boolean().default(true),
      auditReports: z.boolean().default(true),
    })
    .partial()
    .default({}),
});

export const snapshotActionSchema = z.object({
  action: z.enum(["build", "validate", "review", "approve", "publish", "archive"]),
  note: z.string().trim().max(300).optional(),
});

// --- Audit findings ---------------------------------------------------------------
export const findingCreateSchema = z.object({
  severity: z.enum(["low", "medium", "high"]),
  subjectType: safeText(60),
  subjectId: z.string().trim().max(60).optional(),
  refNo: z.string().trim().max(60).optional(),
  titleFa: safeText(160),
  detailFa: safeText(2000),
});

export const findingActionSchema = z.object({
  action: z.enum(["acknowledge", "resolve", "close"]),
  note: z.string().trim().max(500).optional(),
});

export function zodIssues(err: z.ZodError) {
  return err.issues.map((i) => ({ field: i.path.join("."), rule: i.message }));
}
