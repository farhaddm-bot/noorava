/**
 * Opaque session/verification tokens: 256-bit random, only sha256 hash stored.
 */
import { createHash, randomBytes } from "node:crypto";

export function newOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function tokenHash(token: string): string {
  return sha256(token);
}
