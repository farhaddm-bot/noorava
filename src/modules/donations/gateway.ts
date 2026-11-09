/**
 * Payment gateway abstraction (Stage 3, D-018).
 *
 * The platform talks to a PSP through this seam. Today the only adapter is the
 * documented SANDBOX gateway («درگاه آزمایشی — بانک آینده‌نگر») which mimics a
 * real Iranian PSP redirect flow:
 *   1. initiate  -> authority token + hosted payment page URL
 *   2. customer pays on the hosted page
 *   3. PSP -> merchant callback with a signed payload (HMAC-SHA256)
 *   4. merchant VERIFIES server-side; only then is a donation `verified`
 *
 * The frontend success message is never treated as proof of payment
 * (owner STAGE 3 §4). Card credentials are never collected or stored; the
 * recurring flow uses an opaque provider-side mandate reference only.
 * A real PSP (Zarinpal/IDPay/…) plugs in by implementing the same contract —
 * OPEN_DECISIONS OD-01.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

export const SANDBOX_GATEWAY = "nec_sandbox";
/** 15 minutes to complete a redirect payment (matches typical PSP TTYs). */
export const TRANSACTION_TTL_MS = 15 * 60_000;

function sandboxSecret(): string {
  return process.env.NEC_SANDBOX_SECRET || "nec-sandbox-secret-dev-only";
}

/** Whether the sandbox gateway is enabled (SystemSetting, default true). */
export async function gatewayEnabled(): Promise<boolean> {
  const row = await db.systemSetting.findUnique({ where: { key: "donations.sandbox_gateway_enabled" } });
  return row ? JSON.parse(row.valueJson) === true : true;
}

export function newAuthority(): string {
  return `sbx-${randomUUID()}`;
}

export function newReferenceNo(): string {
  return `SBX${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 900 + 100)}`;
}

/** Opaque provider-side mandate token for recurring plans — NOT card data. */
export function newMandateRef(): string {
  return `sbx-mandate-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export interface CallbackParams {
  authority: string;
  status: "success" | "failure";
  referenceNo: string;
  amount: number;
  ts: number;
}

/** Canonical string that both sides sign. */
export function canonicalCallbackString(p: CallbackParams): string {
  return [p.authority, p.status, p.referenceNo, p.amount, p.ts].join("|");
}

export function signCallback(p: CallbackParams): string {
  return createHmac("sha256", sandboxSecret()).update(canonicalCallbackString(p)).digest("hex");
}

export function verifyCallbackSignature(p: CallbackParams, signature: string): boolean {
  const expected = signCallback(p);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature ?? "", "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The hosted payment page inside this deployment (sandbox adapter). */
export function paymentPageUrl(authority: string): string {
  return `/pay/${authority}`;
}

/** Redact anything that could carry credentials from stored callback payloads. */
export function redactCallbackPayload(payload: Record<string, unknown>): string {
  const clone: Record<string, unknown> = { ...payload };
  for (const key of Object.keys(clone)) {
    if (/card|pan|cvv|pin|otp|password|token/i.test(key)) clone[key] = "[redacted]";
  }
  return JSON.stringify(clone).slice(0, 4000);
}
