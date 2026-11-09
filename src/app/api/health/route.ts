import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * S7-Ops: operational health probe (unauthenticated, deliberately returns NO
 * internal data). Used by uptime monitors and the edge before routing.
 * `deep: 1` additionally pings the database.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const started = Date.now();
  let database = "skipped";
  if (url.searchParams.get("deep") === "1") {
    try {
      await db.$queryRaw`SELECT 1`;
      database = "ok";
    } catch {
      database = "error";
    }
  }
  const healthy = database !== "error";
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "noor-ehsan-fatemi-cms",
      time: new Date().toISOString(),
      database,
      latencyMs: Date.now() - started,
    },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
