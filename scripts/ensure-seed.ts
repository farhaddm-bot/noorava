/**
 * ensure-seed — DB self-heal guard, runs before dev/start.
 * ---------------------------------------------------------------------------
 * Problem it solves: the sandbox/platform may recycle the environment and the
 * shipped DB file can end up schema-only (139 tables, 0 rows). The office
 * panel then rejects every login with 401 INVALID_CREDENTIALS.
 *
 * What it does (idempotent, fail-open):
 *   1. `prisma db push --skip-generate`  → sync schema; refuses destructive
 *      changes (no --accept-data-loss), so real data is never touched.
 *   2. If the User table is empty        → run scripts/seed.ts (idempotent).
 *   3. Any error (e.g. DB unreachable)   → log and exit 0 so the server still
 *      starts; login simply remains unavailable instead of blocking boot.
 *
 * Wired into package.json: `dev` and `start`.
 * Run directly: bun scripts/ensure-seed.ts
 */
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

async function main() {
  // 1) Make sure the schema exists and matches (non-destructive).
  try {
    execSync("bunx prisma db push --skip-generate", { stdio: "inherit" });
  } catch (e) {
    console.error("[ensure-seed] prisma db push failed — continuing.", e instanceof Error ? e.message : e);
  }

  // 2) Seed only a truly empty database.
  const db = new PrismaClient();
  try {
    const users = await db.user.count();
    if (users === 0) {
      console.log("[ensure-seed] database is empty — running seed…");
      await import("./seed.ts");
    } else {
      console.log(`[ensure-seed] ok — ${users} users present, seed skipped.`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  // Fail-open: never block server startup.
  console.error("[ensure-seed] skipped:", e instanceof Error ? e.message : e);
  process.exit(0);
});
