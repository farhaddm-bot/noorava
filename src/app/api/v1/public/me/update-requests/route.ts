import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { requestProfileUpdate } from "@/modules/beneficiaries/selfservice.service";
import { updateRequestSchema, zodIssues } from "@/modules/people/validators";

/** Request a profile change — reviewed by the office before applying. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const parsed = updateRequestSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await requestProfileUpdate(
    actor.userId,
    parsed.data.payload,
    parsed.data.note,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(result, req, { status: 201 });
});
