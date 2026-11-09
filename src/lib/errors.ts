/**
 * Typed error hierarchy + API error envelope (API_SPECIFICATION §3).
 * Stable machine codes, English technical messages, Persian userMessage.
 */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "BUSINESS_RULE_VIOLATION"
  | "UNAUTHENTICATED"
  | "PORTAL_MISMATCH"
  | "PERMISSION_DENIED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "IDEMPOTENT_REPLAY"
  | "IDEMPOTENCY_REQUIRED"
  | "RATE_LIMITED"
  | "ACCOUNT_LOCKED"
  | "INVALID_CREDENTIALS"
  | "MFA_REQUIRED"
  | "MFA_INVALID"
  | "INTERNAL_ERROR";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  BUSINESS_RULE_VIOLATION: 400,
  UNAUTHENTICATED: 401,
  PORTAL_MISMATCH: 401,
  PERMISSION_DENIED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  IDEMPOTENT_REPLAY: 409,
  IDEMPOTENCY_REQUIRED: 422,
  RATE_LIMITED: 429,
  ACCOUNT_LOCKED: 423,
  INVALID_CREDENTIALS: 401,
  MFA_REQUIRED: 401,
  MFA_INVALID: 401,
  INTERNAL_ERROR: 500,
};

export interface FieldIssue {
  field: string;
  rule: string;
  expected?: string | number;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly userMessage: string;
  readonly details?: FieldIssue[];
  readonly httpStatus: number;

  constructor(code: ErrorCode, message: string, userMessage: string, details?: FieldIssue[]) {
    super(message);
    this.code = code;
    this.userMessage = userMessage;
    this.details = details;
    this.httpStatus = STATUS[code];
  }
}

export const errors = {
  validation: (message = "Validation failed", details?: FieldIssue[]) =>
    new AppError("VALIDATION_ERROR", message, "اطلاعات وارد شده معتبر نیست.", details),
  /** Validation error with an explicit Persian user message. */
  validationFa: (messageEn: string, userMessageFa: string, details?: FieldIssue[]) =>
    new AppError("VALIDATION_ERROR", messageEn, userMessageFa, details),
  business: (message: string, userMessage: string) =>
    new AppError("BUSINESS_RULE_VIOLATION", message, userMessage),
  unauthenticated: (message = "Authentication required") =>
    new AppError("UNAUTHENTICATED", message, "برای ادامه باید وارد حساب خود شوید."),
  portalMismatch: (message = "Session portal does not match this endpoint") =>
    new AppError("PORTAL_MISMATCH", message, "این بخش فقط برای پنل سازمانی است."),
  permission: (message = "Missing required permission") =>
    new AppError("PERMISSION_DENIED", message, "شما دسترسی لازم برای این عملیات را ندارید."),
  notFound: (message = "Resource not found") =>
    new AppError("NOT_FOUND", message, "موردی یافت نشد."),
  conflict: (message: string, userMessage: string) =>
    new AppError("CONFLICT", message, userMessage),
  rateLimited: (message = "Too many requests") =>
    new AppError("RATE_LIMITED", message, "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد تلاش کنید."),
  accountLocked: (message: string, userMessage: string) =>
    new AppError("ACCOUNT_LOCKED", message, userMessage),
  invalidCredentials: () =>
    new AppError(
      "INVALID_CREDENTIALS",
      "Invalid credentials",
      "اطلاعات ورود نادرست است.",
    ),
  mfaRequired: () =>
    new AppError("MFA_REQUIRED", "TOTP code required", "کد تأیید دومرحله‌ای لازم است."),
  mfaInvalid: () =>
    new AppError("MFA_INVALID", "Invalid TOTP code", "کد تأیید دومرحله‌ای نادرست است."),
  internal: (message = "Internal error") =>
    new AppError("INTERNAL_ERROR", message, "خطای غیرمنتظره رخ داد. لطفاً دوباره تلاش کنید."),
};

/** Wrap any thrown value into an AppError INTERNAL_ERROR (safe by default). */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  return errors.internal(err instanceof Error ? err.message : String(err));
}
