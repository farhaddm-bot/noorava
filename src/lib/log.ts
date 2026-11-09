/**
 * Structured logger (Stage 1) — English, JSON lines to stdout.
 * Scrubbers drop P2/P3 patterns (phones, emails, national IDs, credentials)
 * so no sensitive value can leak into logs (SECURITY_ARCHITECTURE §8).
 */
import { config } from "@/lib/config";

type Level = "debug" | "info" | "warn" | "error";

const SENSITIVE_KEYS = [
  "password", "passwordhash", "newpassword", "oldpassword", "currentpassword",
  "token", "tokanhash", "tokenhash", "secret", "mfasecret", "authorization",
  "cookie", "set-cookie", "idempotencykey", "otp", "code",
];

const PATTERNS: Array<[RegExp, string]> = [
  // Iranian mobile numbers
  [/\b(?:\+98|0098|0)?9\d{9}\b/g, "[phone]"],
  // Emails
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  // National ID (10 digits, not part of a longer number)
  [/\b\d{10}\b/g, "[national-id]"],
];

function scrubString(s: string): string {
  let out = s;
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out;
}

export function scrub(value: unknown, key?: string): unknown {
  if (value == null) return value;
  if (key && SENSITIVE_KEYS.includes(key.toLowerCase().replace(/[_\s-]/g, ""))) {
    return "[redacted]";
  }
  if (typeof value === "string") return scrubString(value);
  if (Array.isArray(value)) return value.map((v) => scrub(v));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrub(v, k);
    }
    return out;
  }
  return value;
}

function emit(level: Level, msg: string, meta?: Record<string, unknown>) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    env: config.app.environment,
    msg: scrubString(msg),
    ...(meta ? (scrub(meta) as Record<string, unknown>) : {}),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  debug: (msg: string, meta?: Record<string, unknown>) => {
    if (!config.app.isProd) emit("debug", msg, meta);
  },
  info: (msg: string, meta?: Record<string, unknown>) => emit("info", msg, meta),
  warn: (msg: string, meta?: Record<string, unknown>) => emit("warn", msg, meta),
  error: (msg: string, meta?: Record<string, unknown>) => emit("error", msg, meta),
};
