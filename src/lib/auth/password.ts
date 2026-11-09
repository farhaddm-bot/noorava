/**
 * Password management (Stage 1) — argon2id per OWASP parameters.
 * Re-hash on login when parameters drift (transparent upgrade).
 */
import { hash, verify, Algorithm } from "@node-rs/argon2";
import { config } from "@/lib/config";

const ARGON_OPTS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, ARGON_OPTS);
}

export async function verifyPassword(hashValue: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashValue, plain, ARGON_OPTS);
  } catch {
    return false;
  }
}

/**
 * True when a stored hash was produced with different Argon2 parameters
 * (e.g. older OWASP settings). Successful logins transparently re-hash —
 * the promised "upgrade on drift" behaviour (S7 hardening).
 */
export function needsRehash(hashValue: string): boolean {
  const match = /m=(\d+),t=(\d+),p=(\d+)/.exec(hashValue);
  if (!match) return true; // unknown format — force upgrade
  const [m, t, p] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return m !== ARGON_OPTS.memoryCost || t !== ARGON_OPTS.timeCost || p !== ARGON_OPTS.parallelism;
}

/** Password policy: length >= 10, must contain letters and digits (no composition theater). */
export function passwordPolicyError(plain: string): string | null {
  if (plain.length < config.password.minLength) {
    return `رمز عبور باید حداقل ${config.password.minLength} نویسه باشد.`;
  }
  if (/^\s|\s$/.test(plain)) {
    return "رمز عبور نمی‌تواند با فاصله شروع یا پایان یابد.";
  }
  if (!/[A-Za-z]/.test(plain) || !/\d/.test(plain)) {
    return "رمز عبور باید شامل حروف و اعداد باشد.";
  }
  return null;
}

/** Uniform-cost dummy verify for unknown accounts (timing parity, no user enumeration). */
const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdAAAAAAAAAAA$"
  + "LJfmVCGDVvOOH1TWH8oG0jFdYQyiundVY13YdvtFI9M";
export async function dummyVerify(): Promise<void> {
  try {
    await verify(DUMMY_HASH, "timing-parity-unknown-account", ARGON_OPTS);
  } catch {
    /* expected */
  }
}
