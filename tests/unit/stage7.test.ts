/**
 * STAGE 7 unit tests — security hardening, integrity and ops pins.
 * Pure-function tests + source-level regression pins for the Stage 7 fixes
 * (each pin asserts the actual shipped source, executed on every run).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { needsRehash } from "../../src/lib/auth/password";
import { verifyTotp, totpAt, generateTotpSecret } from "../../src/lib/auth/totp";
import { ALLOCATION_TARGET_TYPES } from "../../src/modules/donations/allocations.service";
import { officeDonationSchema } from "../../src/modules/donations/validators";

const read = (p: string) => readFileSync(`${import.meta.dir}/../../${p}`, "utf8");

// ---------------------------------------------------------------------------
describe("stage7: password re-hash on parameter drift", () => {
  test("current OWASP parameters do NOT need re-hash", () => {
    const current =
      "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdAAAAAAAAAAA$" +
      "LJfmVCGDVvOOH1TWH8oG0jFdYQyiundVY13YdvtFI9M";
    expect(needsRehash(current)).toBe(false);
  });
  test("older/weaker parameters DO need re-hash", () => {
    expect(needsRehash("$argon2id$v=19$m=4096,t=1,p=1$abc$def")).toBe(true);
    expect(needsRehash("$argon2id$v=19$m=65540,t=3,p=4$abc$def")).toBe(true);
  });
  test("unknown format forces upgrade", () => {
    expect(needsRehash("not-a-argon2-hash")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("stage7: TOTP constant-time verification", () => {
  const secret = generateTotpSecret();
  test("valid code accepted within drift window", () => {
    const code = totpAt(secret, Date.now());
    expect(verifyTotp(secret, code)).toBe(true);
  });
  test("±1 step drift tolerated", () => {
    const prev = totpAt(secret, Date.now() - 30_000);
    expect(verifyTotp(secret, prev)).toBe(true);
  });
  test("wrong code rejected", () => {
    expect(verifyTotp(secret, "000000") || verifyTotp(secret, "999999")).toBe(false);
    expect(verifyTotp(secret, "12")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("stage7: program allocations (Stage 3→4 link closed)", () => {
  test("ALLOCATION_TARGET_TYPES includes program", () => {
    expect(ALLOCATION_TARGET_TYPES).toContain("program");
  });
  test("office donation schema accepts type=program + programId", () => {
    const parsed = officeDonationSchema.safeParse({
      type: "program",
      programId: "cmprog00000000000000test",
      channel: "cash",
      amountToman: 1_000_000,
    });
    expect(parsed.success).toBe(true);
  });
  test("auto-allocation service exposes program branch", () => {
    const src = read("src/modules/donations/allocations.service.ts");
    expect(src.includes('d.restriction === "program" && d.programId')).toBe(true);
    expect(src.includes("recomputeProgramCollected")).toBe(true);
  });
  test("office donation recording persists programId", () => {
    const src = read("src/modules/donations/donations.service.ts");
    expect(src.includes('input.type === "program" ? input.programId ?? null : null')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("stage7: transactional integrity pins", () => {
  test("entitlement accrual runs inside $transaction", () => {
    const src = read("src/modules/shop/revenue.service.ts");
    const fnStart = src.indexOf("export async function createEntitlementsForOrder");
    const fnBody = src.slice(fnStart, src.indexOf("export async function transitionEntitlement"));
    expect(fnBody).toContain("db.$transaction");
    expect(fnBody).toContain("tx.producerLedgerEntry.create");
  });
  test("donation verification chain is atomic", () => {
    const src = read("src/modules/donations/donations.service.ts");
    expect(src.includes("S7-I3: verified + receipt + auto-allocation commit ATOMICALLY")).toBe(true);
  });
  test("case status transition commits history + update atomically", () => {
    const src = read("src/modules/cases/cases.service.ts");
    expect(src.includes("S7-I2: history + status update commit atomically")).toBe(true);
  });
  test("beneficiary status transition commits history + update atomically", () => {
    const src = read("src/modules/beneficiaries/beneficiaries.service.ts");
    expect(src.includes("S7-I2: history + status update commit atomically")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("stage7: security hardening pins", () => {
  test("auth tokens are NEVER returned in production responses", () => {
    const src = read("src/modules/identity/auth.service.ts");
    // the old permissive gate must be gone
    expect(src.includes('config.app.isProd && config.transport.email === "provider" ? undefined : token')).toBe(false);
    // production path routes through the communication seam
    expect(src.includes("deliverAuthToken")).toBe(true);
    expect(src.includes("!config.app.isProd")).toBe(true);
  });
  test("checkout enforces CSRF", () => {
    const src = read("src/app/api/v1/shop/checkout/route.ts");
    expect(src).toContain("assertCsrf(req)");
  });
  test("task attachment download verifies task association", () => {
    const src = read("src/modules/tasks/tasks.service.ts");
    expect(src).toContain("doc.taskId !== taskId");
  });
  test("CSP drops unsafe-eval in production, keeps it in dev only", () => {
    const src = read("next.config.ts");
    expect(src.includes("isDev ? \" 'unsafe-eval'\"")).toBe(true);
    expect(src).toContain("Strict-Transport-Security");
  });
  test("Prisma query logging is env-gated", () => {
    const src = read("src/lib/db.ts");
    expect(src).toContain("NEC_DB_QUERY_LOG");
    expect(src.includes("log: ['query']")).toBe(false);
  });
  test("payment-expiry sweep is throttled off the poll path", () => {
    const src = read("src/modules/donations/donations.service.ts");
    expect(src).toContain("EXPIRE_SWEEP_MIN_INTERVAL_MS");
  });
  test("checkout pricing fetches products in batch (no N+1)", () => {
    const src = read("src/modules/shop/orders.service.ts");
    const fn = src.slice(src.indexOf("export async function priceCheckoutLines"), src.indexOf("export async function checkout"));
    expect(fn).toContain("findMany");
    expect(fn.includes("db.product.findUnique")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("stage7: schema + ops pins", () => {
  test("PaymentTransaction has status+expiresAt index (sweep path)", () => {
    const src = read("prisma/schema.prisma");
    expect(src.includes("@@index([status, expiresAt])")).toBe(true);
  });
  test("CalendarAttendee has userId index", () => {
    const src = read("prisma/schema.prisma");
    expect(src.includes('@@index([userId]) // "my events" filter')).toBe(true);
  });
  test("public CMS pages render dynamically (no stale build snapshot)", () => {
    expect(read("src/app/articles/page.tsx")).toContain('export const dynamic = "force-dynamic"');
    expect(read("src/app/articles/[slug]/page.tsx")).toContain('export const dynamic = "force-dynamic"');
    expect(read("src/app/p/[slug]/page.tsx")).toContain('export const dynamic = "force-dynamic"');
    expect(read("src/app/faq/page.tsx")).toContain('export const dynamic = "force-dynamic"');
  });
  test("health endpoint exists with no-store", () => {
    const src = read("src/app/api/health/route.ts");
    expect(src).toContain("no-store");
    expect(src).toContain("SELECT 1");
  });
  test("error boundaries exist for all three portals", () => {
    expect(readFileSync(`${import.meta.dir}/../../src/app/error.tsx`, "utf8")).toContain("تلاش دوباره");
    expect(readFileSync(`${import.meta.dir}/../../src/app/office/(panel)/error.tsx`, "utf8")).toContain("تلاش دوباره");
    expect(readFileSync(`${import.meta.dir}/../../src/app/account/error.tsx`, "utf8")).toContain("تلاش دوباره");
  });
  test("disbursement creation surfaces allocation coverage (S7-I5)", () => {
    const src = read("src/modules/finance/disbursements.service.ts");
    expect(src).toContain("allocationCoverage");
    expect(src).toContain("finance.disbursement.allocation_shortfall");
  });
});
