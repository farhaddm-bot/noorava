import { ok, route, assertCsrf, getClientIp, getRequestId } from "@/lib/http";
import { startMfaEnrollment } from "@/modules/identity/auth.service";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import type { Portal } from "@/lib/auth/session";

/** Begin TOTP enrollment: returns the secret + otpauth URI (shown once). */
export const POST = route(async (req) => {
  assertCsrf(req);
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const result = await startMfaEnrollment(actor.userId, {
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
    requestId: getRequestId(req),
  });
  return ok(result, req);
});
