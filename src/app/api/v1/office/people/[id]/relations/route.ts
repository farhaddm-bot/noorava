import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addRelation, removeRelation } from "@/modules/people/people.service";
import { relationSchema, zodIssues } from "@/modules/people/validators";

/** Registry relation kinds (donor/customer/…) — `person.update`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const { id } = await ctx.params as { id: string };
  const parsed = relationSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(
    await addRelation(id, parsed.data.kind, parsed.data.note, actor.userId, { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId }),
    req,
    { status: 201 },
  );
});

/** Delete a registry relation — `person.update`. */
export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const { id } = await ctx.params as { id: string };
  const body = (await readJson(req)) as { relationId?: string };
  if (!body.relationId) throw errors.validation("relationId required");
  await removeRelation(id, body.relationId, actor.userId, { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId });
  return ok({ removed: true }, req);
});
