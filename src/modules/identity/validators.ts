/**
 * Boundary validators (Stage 1) — zod strict schemas; Persian digits normalized
 * before parsing; phone pattern 09xxxxxxxxx enforced (API_SPECIFICATION §4).
 */
import { z } from "zod";
import { normalizeFaDigits } from "@/lib/jalali";

const phoneSchema = z
  .string()
  .transform((v) => normalizeFaDigits(v).replace(/[\s-]/g, ""))
  .refine((v) => /^09\d{9}$/.test(v), { message: "شماره موبایل باید به شکل 09xxxxxxxxx باشد" });

const emailSchema = z.string().trim().toLowerCase().pipe(z.email({ message: "ایمیل معتبر نیست" }));

export const registerSchema = z.strictObject({
  firstName: z.string().trim().min(2, "نام حداقل ۲ نویسه").max(60),
  lastName: z.string().trim().min(2, "نام خانوادگی حداقل ۲ نویسه").max(60),
  email: emailSchema,
  phone: phoneSchema.optional(),
  password: z.string().min(10, "رمز عبور حداقل ۱۰ نویسه").max(200),
  accountKind: z.enum(["DONOR", "CUSTOMER", "BENEFICIARY"]),
});

export const loginSchema = z.strictObject({
  identity: z.string().trim().min(3, "ایمیل یا شماره موبایل را وارد کنید").max(200),
  password: z.string().min(1, "رمز عبور لازم است").max(200),
  totp: z.string().trim().max(10).optional(),
  portal: z.enum(["public", "office"]),
});

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10, "رمز عبور جدید حداقل ۱۰ نویسه").max(200),
});

export const resetRequestSchema = z.strictObject({ identity: z.string().trim().min(3).max(200) });

export const resetConfirmSchema = z.strictObject({
  token: z.string().min(10).max(200),
  password: z.string().min(10).max(200),
});

export const verifyEmailSchema = z.strictObject({ token: z.string().min(10).max(200) });

export const mfaConfirmSchema = z.strictObject({ code: z.string().trim().regex(/^\d{6}$/, "کد ۶ رقمی وارد کنید") });
export const mfaDisableSchema = z.strictObject({ password: z.string().min(1).max(200) });

export const markReadSchema = z.strictObject({ ids: z.array(z.string()).max(100).optional(), all: z.boolean().optional() });

export const createStaffUserSchema = z.strictObject({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(2).max(60),
  email: emailSchema,
  phone: phoneSchema.optional(),
  password: z.string().min(10).max(200),
  employeeNo: z.string().trim().regex(/^EMP-\d{4,6}$/, "قالب EMP-0000"),
  departmentId: z.string().optional(),
  roleIds: z.array(z.string()).min(1, "حداقل یک نقش لازم است").max(10),
});

export const inviteSchema = z.strictObject({
  email: emailSchema,
  displayNameFa: z.string().trim().min(3).max(120),
  phone: phoneSchema.optional(),
  departmentId: z.string().optional(),
  roleIds: z.array(z.string()).min(1).max(10),
});

export const acceptInviteSchema = z.strictObject({ token: z.string().min(10).max(200), password: z.string().min(10).max(200) });

export const assignRoleSchema = z.strictObject({
  roleId: z.string(),
  scopeType: z.enum(["global", "department", "assigned", "own"]).default("global"),
  scopeId: z.string().default(""),
});

export const revokeRoleSchema = z.strictObject({ roleId: z.string() });

export const statusActionSchema = z.strictObject({ action: z.enum(["activate", "deactivate", "suspend"]) });

export const departmentAssignSchema = z.strictObject({ departmentId: z.string().nullable() });

export const departmentCreateSchema = z.strictObject({
  code: z.string().trim().regex(/^[A-Z_]{2,30}$/, "کد لاتین بزرگ"),
  nameFa: z.string().trim().min(2).max(120),
});

export const listUsersQuery = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["active", "locked", "disabled"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

export const auditQuery = z.object({
  action: z.string().trim().max(100).optional(),
  actorUserId: z.string().trim().max(64).optional(),
  success: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

export const searchQuery = z.object({ q: z.string().trim().min(2).max(120) });

/** Map a ZodError to the envelope details shape. */
export function zodIssues(err: z.ZodError): Array<{ field: string; rule: string; expected?: string | number }> {
  return err.issues.map((i) => ({
    field: i.path.join(".") || "body",
    rule: i.code,
    expected: typeof i.message === "string" ? i.message : undefined,
  }));
}
