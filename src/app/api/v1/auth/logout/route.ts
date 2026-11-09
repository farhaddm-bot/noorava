import { ok, route, assertCsrf } from "@/lib/http";
import { logoutCurrent } from "@/modules/identity/auth.service";
import { getActor } from "@/lib/auth/rbac";
import type { Portal } from "@/lib/auth/session";
import { getClientIp, getUserAgent } from "@/lib/http";

export const POST = route(async (req) => {
  assertCsrf(req);
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (actor) {
    await logoutCurrent(portal, actor.userId, actor.sessionId, {
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
      requestId: req.headers.get("x-request-id") ?? "",
    });
  }
  return ok({ loggedOut: true }, req);
});
