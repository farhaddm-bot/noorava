/**
 * Next.js instrumentation — runs once per server boot (dev + production
 * standalone), BEFORE the first request is served. This is the bulletproof
 * DB self-heal: the publish pipeline does not run `bun run start`, so the
 * guarantee must live inside the compiled server bundle itself.
 *
 * Behaviour (fail-open, never blocks or crashes boot):
 *   1. User table has rows            → nothing to do.
 *   2. User table empty               → run the full idempotent seed
 *      (scripts/seed.ts) so office credentials always exist.
 *   3. Schema/DB unavailable or error → log and continue.
 *
 * Opt-outs: NEC_NO_AUTOSEED=1 disables; NEC_SEED_AUTORUN=1 is the direct-run
 * flag used by `bun scripts/seed.ts` / `bun run db:seed`.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEC_NO_AUTOSEED === "1") return;

  const g = globalThis as typeof globalThis & { __necAutoseed?: Promise<void> };
  g.__necAutoseed ??= (async () => {
    try {
      const { PrismaClient } = await import("@prisma/client");
      const probe = new PrismaClient();
      let users = -1;
      try {
        users = await probe.user.count();
      } finally {
        await probe.$disconnect();
      }
      if (users > 0) {
        console.log(`[nec-autoseed] ok — ${users} users present, seed skipped.`);
        return;
      }
      console.log("[nec-autoseed] database is empty — running full seed (this may take a few seconds)…");
      const seed = await import("../scripts/seed.ts");
      await seed.runSeed();
      console.log("[nec-autoseed] seed completed.");
    } catch (e) {
      console.error("[nec-autoseed] skipped:", e instanceof Error ? e.message : e);
    }
  })();
  await g.__necAutoseed;
}
