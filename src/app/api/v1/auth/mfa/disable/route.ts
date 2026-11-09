import { ok, readJson, route, assertCsrf, getClientIp, getRequestId } from "@/lib/http";
import { disableMfa } from "@/modules/identity/auth.service";
import { mfaDisableSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { getActor } from "@/lib/auth/rbac";
import type { Portal } from "@/lib/auth/session";

export const POST = route(async (req) => {
  assertCsrf(req);
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  const parsed = mfaDisableSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await disableMfa(actor.userId, parsed.data.password, {
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
    requestId: getRequestId(req),
  });
  return ok({ disabled: true }, req);
});
