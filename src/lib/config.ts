/**
 * Central configuration (Stage 1).
 * All values come from env with safe defaults; nothing here is a secret.
 * Engineering language: English. User-facing copy lives in components (Persian).
 */
function intEnv(name: string, def: number): number {
  const v = process.env[name];
  if (!v) return def;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

export const config = {
  app: {
    name: "موسسه خیریه نور احسان فاطمی",
    nameEn: "Noor Ehsan Fatemi Charity Institute",
    /** Internal timezone: dates stored UTC, presented Jalali/Tehran. */
    timezone: process.env.NEC_TIMEZONE || "Asia/Tehran",
    /** Currency unit for storage is integer Toman; display configurable. */
    currency: (process.env.NEC_CURRENCY || "TOMAN") as "TOMAN" | "RIAL",
    environment: process.env.NODE_ENV || "development",
    isProd: process.env.NODE_ENV === "production",
    /** Absolute origin used in outbound links (reset/verify e-mails). */
    publicBaseUrl: process.env.NEC_PUBLIC_BASE_URL || "",
  },
  session: {
    /** Portal-scoped cookie names (SPEC §4 / ARCHITECTURE §2.2). */
    publicCookie: "nec_pub",
    officeCookie: "nec_office",
    csrfCookie: "nec_csrf",
    /** Office: 8h idle / 12h absolute. Public: 30d sliding. Milliseconds. */
    officeIdleMs: intEnv("NEC_OFFICE_SESSION_IDLE_MIN", 8 * 60) * 60_000,
    officeAbsoluteMs: intEnv("NEC_OFFICE_SESSION_ABSOLUTE_MIN", 12 * 60) * 60_000,
    publicIdleMs: intEnv("NEC_PUBLIC_SESSION_IDLE_MIN", 30 * 24 * 60) * 60_000,
    publicAbsoluteMs: intEnv("NEC_PUBLIC_SESSION_ABSOLUTE_MIN", 60 * 24 * 60) * 60_000,
  },
  lockout: {
    /** 5 failures -> 15 min lockout, exponential, cap 24h. */
    maxAttempts: intEnv("NEC_LOCKOUT_MAX_ATTEMPTS", 5),
    baseLockMinutes: intEnv("NEC_LOCKOUT_BASE_MIN", 15),
    maxLockMinutes: intEnv("NEC_LOCKOUT_MAX_MIN", 24 * 60),
  },
  rateLimit: {
    /** Per-IP auth bucket: generous enough for shared office NAT; the real
     *  brute-force defenses are the per-identity bucket + account lockout. */
    authPerMinute: intEnv("NEC_RL_AUTH", 30),
    mutatingPerMinute: intEnv("NEC_RL_MUTATING", 60),
    readPerMinute: intEnv("NEC_RL_READ", 240),
  },
  password: {
    minLength: intEnv("NEC_PASSWORD_MIN_LENGTH", 10),
  },
  verification: {
    emailVerifyMinutes: intEnv("NEC_VERIFY_EMAIL_MIN", 60 * 24),
    passwordResetMinutes: intEnv("NEC_RESET_MIN", 30),
    invitationDays: intEnv("NEC_INVITE_DAYS", 7),
  },
  bootstrap: {
    email: process.env.NEC_BOOTSTRAP_ADMIN_EMAIL || "admin@noorehsan.local",
    phone: process.env.NEC_BOOTSTRAP_ADMIN_PHONE || "09382212197",
    password: process.env.NEC_BOOTSTRAP_ADMIN_PASSWORD || "NecAdmin!2026x",
  },
  /**
   * Outbound transports for verification email/SMS are not provisioned yet
   * (OPEN_DECISIONS OD-04/OD-05). In "console" mode tokens are logged and
   * returned to trusted surfaces for testing; "provider" mode is a placeholder.
   */
  transport: {
    email: (process.env.NEC_EMAIL_TRANSPORT || "console") as "console" | "provider",
    sms: (process.env.NEC_SMS_TRANSPORT || "console") as "console" | "provider",
  },
} as const;

export type AppConfig = typeof config;
