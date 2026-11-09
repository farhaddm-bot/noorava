import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { mergePeople } from "@/modules/people/people.service";
import { mergeSchema, zodIssues } from "@/modules/people/validators";

/** Authorized duplicate merge — `person.merge`; fully audited. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.merge");
  const { id } = await ctx.params as { id: string };
  const parsed = mergeSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await mergePeople(
    { survivorId: id, mergedId: parsed.data.mergedId, reason: parsed.data.reason },
    actor.userId,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok(result, req);
});
