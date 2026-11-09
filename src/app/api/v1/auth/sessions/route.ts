import { ok, route } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import type { Portal } from "@/lib/auth/session";

/** Device/session visibility for the signed-in user (both portals). */
export const GET = route(async (req) => {
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const sessions = await db.session.findMany({
    where: { userId: actor.userId, revokedAt: null, portal },
    orderBy: { lastSeenAt: "desc" },
    take: 50,
  });
  return ok(
    sessions.map((s) => ({
      id: s.id,
      portal: s.portal,
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      absoluteExpiresAt: s.absoluteExpiresAt,
      current: s.id === actor.sessionId,
    })),
    req,
  );
});
