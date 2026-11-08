import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { revokeSessionById } from "@/lib/auth/session";
import { auditAuth } from "@/modules/identity/audit.service";
import type { Portal } from "@/lib/auth/session";

/** Revoke one of the actor's own sessions (device/session visibility & control). */
export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params;
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const session = await db.session.findUnique({ where: { id } });
  if (!session || session.userId !== actor.userId) throw errors.notFound("Session not found");
  await revokeSessionById(id, "revoked_by_user");
  await auditAuth.sessionRevoked({
    actorUserId: actor.userId,
    entityId: id,
    targetUserId: session.userId,
    requestId: ctx.requestId,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return ok({ revoked: true }, req);
});
