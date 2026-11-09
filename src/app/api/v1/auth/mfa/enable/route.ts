import { ok, readJson, route, assertCsrf, getClientIp, getRequestId } from "@/lib/http";
import { confirmMfaEnrollment } from "@/modules/identity/auth.service";
import { mfaConfirmSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { getActor } from "@/lib/auth/rbac";
import type { Portal } from "@/lib/auth/session";

export const POST = route(async (req) => {
  assertCsrf(req);
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const parsed = mfaConfirmSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid code", zodIssues(parsed.error));
  await confirmMfaEnrollment(actor.userId, parsed.data.code, {
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
    requestId: getRequestId(req),
  });
  return ok({ enabled: true }, req);
});
