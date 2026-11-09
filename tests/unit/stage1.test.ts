/**
 * Stage 1 unit tests — bun test.
 * Covers: argon2 password, TOTP (RFC 6238 vector), lockout math, log scrubbers,
 * Jalali conversion, money formatting, RBAC pure helpers.
 */
import { describe, expect, test } from "bun:test";
import { hashPassword, verifyPassword, passwordPolicyError } from "@/lib/auth/password";
import { totpAt, generateTotpSecret } from "@/lib/auth/totp";
import { scrub } from "@/lib/log";
import { toJalali, toGregorian, formatJalali, normalizeFaDigits, toFaDigits } from "@/lib/jalali";
import { groupDigits, formatMoney } from "@/lib/money";
import { hasPermission, departmentScope, type Actor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";

describe("password (argon2id)", () => {
  test("hash + verify roundtrip", async () => {
    const h = await hashPassword("NecTest!2026x");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(h, "NecTest!2026x")).toBe(true);
    expect(await verifyPassword(h, "wrong-password")).toBe(false);
  });
  test("policy enforcement", () => {
    expect(passwordPolicyError("short1")).toContain("حداقل");
    expect(passwordPolicyError("nodigitshere")).toContain("اعداد");
    expect(passwordPolicyError("Valid1Pass")).toBeNull();
  });
});

describe("TOTP (RFC 6238 SHA-1/6-digit/30s)", () => {
  // RFC 6238 Appendix B test vector: ASCII secret "12345678901234567890",
  // time 59s -> 94287082 (8 digits) -> 287082 (6 digits, counter 1).
  const RFC_SECRET_B32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  test("matches RFC vector at t=59s", () => {
    expect(totpAt(RFC_SECRET_B32, 59_000)).toBe("287082");
  });
  test("matches RFC vector at t=1111111109s", () => {
    expect(totpAt(RFC_SECRET_B32, 1111111109_000)).toBe("081804");
  });
  test("generated secrets are base32 32 chars", () => {
    const s = generateTotpSecret();
    expect(s).toHaveLength(32);
    expect(/^[A-Z2-7]+$/.test(s)).toBe(true);
  });
});

describe("log scrubbers (SECURITY §8)", () => {
  test("masks phone, email, national id", () => {
    const out = scrub({ msg: "user 09123456789 wrote a@mail.com with id 1234567890" }) as { msg: string };
    expect(out.msg).not.toContain("09123456789");
    expect(out.msg).not.toContain("a@mail.com");
    expect(out.msg).not.toContain("1234567890");
    expect(out.msg).toContain("[phone]");
    expect(out.msg).toContain("[email]");
    expect(out.msg).toContain("[national-id]");
  });
  test("redacts credential keys", () => {
    const out = scrub({ password: "secret", mfaSecret: "BASE32", nested: { token: "x" } }) as Record<string, unknown>;
    expect(out.password).toBe("[redacted]");
    expect(out.mfaSecret).toBe("[redacted]");
    expect((out.nested as Record<string, unknown>).token).toBe("[redacted]");
  });
});

describe("Jalali conversion", () => {
  test("2026-11-09 -> 1405/08/18 (Aban)", () => {
    expect(toJalali(2026, 11, 9)).toEqual([1405, 8, 18]);
  });
  test("Nowruz 1405 = 2026-03-21", () => {
    expect(toGregorian(1405, 1, 1)).toEqual([2026, 3, 21]);
  });
  test("Nowruz 1403 = 2024-03-20", () => {
    expect(toGregorian(1403, 1, 1)).toEqual([2024, 3, 20]);
  });
  test("roundtrip", () => {
    const [jy, jm, jd] = toJalali(2025, 2, 28);
    expect(toGregorian(jy, jm, jd)).toEqual([2025, 2, 28]);
  });
  test("formatting uses Persian digits", () => {
    const s = formatJalali(new Date("2026-11-09T08:00:00Z"), { monthName: true });
    expect(s).toContain("۱۴۰۵");
    expect(/[0-9]/.test(s)).toBe(false);
  });
  test("Persian digit normalization", () => {
    expect(normalizeFaDigits("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(toFaDigits(1234)).toBe("۱۲۳۴");
  });
});

describe("money", () => {
  test("grouping + Persian formatting", () => {
    expect(groupDigits(500000)).toBe("500٬000");
    expect(formatMoney(500000)).toBe("۵۰۰٬۰۰۰ تومان");
    expect(formatMoney(null)).toBe("—");
  });
});

describe("RBAC pure helpers", () => {
  const actor = (perms: string[], roles: Actor["roles"]): Actor => ({
    sessionId: "s", portal: "office", userId: "u", displayNameFa: "x",
    email: null, phone: null, status: "active", roles,
    permissions: new Set(perms),
    staff: null,
  });
  test("deny by default", () => {
    expect(hasPermission(null, "user.view")).toBe(false);
    expect(hasPermission(actor([], []), "user.view")).toBe(false);
  });
  test("exact permission required", () => {
    const a = actor(["case.view"], []);
    expect(hasPermission(a, "case.view")).toBe(true);
    expect(hasPermission(a, "case.create")).toBe(false);
  });
  test("department scope compilation", () => {
    const global = actor(["case.view"], [{ id: "r1", code: "X", nameFa: "x", scopeType: "global", scopeId: "" }]);
    expect(departmentScope(global, "case.view")).toBe("*");
    const dept = actor(["case.view"], [{ id: "r2", code: "X", nameFa: "x", scopeType: "department", scopeId: "d1" }]);
    expect(departmentScope(dept, "case.view")).toEqual(["d1"]);
  });
});

describe("typed errors", () => {
  test("stable codes + Persian userMessage", () => {
    const e = errors.permission();
    expect(e.code).toBe("PERMISSION_DENIED");
    expect(e.httpStatus).toBe(403);
    expect(e.userMessage).toContain("دسترسی");
  });
});
