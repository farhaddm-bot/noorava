/**
 * TOTP (RFC 6238) — optional MFA, SHA-1/6-digit/30s (authenticator-app standard).
 * Self-contained: base32 encode/decode + HMAC-SHA1 via node:crypto.
 */
import { createHmac, randomBytes } from "node:crypto";

const B32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(): string {
  const buf = randomBytes(20); // 160-bit secret
  let bits = "";
  for (const byte of buf) bits += byte.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i + 5 <= bits.length; i += 5) {
    out += B32_ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
  }
  return out;
}

function base32Decode(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const ch of clean) {
    const idx = B32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    bits += idx.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function hotp(secretBuf: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter % 2 ** 32, 4);
  const hmac = createHmac("sha1", secretBuf).update(buf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code =
    ((hmac[offset]! & 0x7f) << 24) |
    (hmac[offset + 1]! << 16) |
    (hmac[offset + 2]! << 8) |
    hmac[offset + 3]!;
  return String(code % 1_000_000).padStart(6, "0");
}

/** Compute the 6-digit TOTP at a given epoch-ms (testable reference point). */
export function totpAt(secret: string, timeMs: number): string {
  const secretBuf = base32Decode(secret);
  if (secretBuf.length === 0) throw new Error("empty secret");
  return hotp(secretBuf, Math.floor(timeMs / 30_000));
}

/** Constant-time string equality (avoids code-shape timing leaks). */
function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Verify a 6-digit code with ±1 step (30s) drift tolerance (constant-time). */
export function verifyTotp(secret: string, token: string, window = 1): boolean {
  const clean = token.replace(/\D/g, "");
  if (clean.length !== 6) return false;
  const secretBuf = base32Decode(secret);
  if (secretBuf.length === 0) return false;
  const counter = Math.floor(Date.now() / 30_000);
  for (let i = -window; i <= window; i++) {
    if (timingSafeEqualStr(hotp(secretBuf, counter + i), clean)) return true;
  }
  return false;
}

export function otpauthUri(email: string, secret: string, issuer = "NoorEhsan-Fatemi"): string {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
