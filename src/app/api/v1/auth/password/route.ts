import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { changePassword } from "@/modules/identity/auth.service";
import { changePasswordSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { getActor } from "@/lib/auth/rbac";
import type { Portal } from "@/lib/auth/session";
import { getClientIp, getUserAgent } from "@/lib/http";

/** Change password (re-hash + revoke other sessions in both portals). */
export const PUT = route(async (req) => {
  assertCsrf(req);
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const parsed = changePasswordSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await changePassword(actor.userId, parsed.data.currentPassword, parsed.data.newPassword, actor.sessionId, {
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    requestId: req.headers.get("x-request-id") ?? "",
  });
  return ok({ changed: true }, req);
});
