import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addPersonRelationship, endPersonRelationship } from "@/modules/people/people.service";
import { personRelationshipSchema, zodIssues } from "@/modules/people/validators";

/** Person-to-person ties (parent/child/spouse/guardian/…) — `household.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "household.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = personRelationshipSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await addPersonRelationship(
    id,
    parsed.data.toPersonId,
    parsed.data.kind,
    parsed.data.note,
    actor.userId,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ added: true }, req, { status: 201 });
});

/** End a person-to-person tie (history kept). */
export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "household.manage");
  const body = (await readJson(req)) as { relationshipId?: string };
  if (!body.relationshipId) throw errors.validation("relationshipId required");
  await endPersonRelationship(body.relationshipId, actor.userId, { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId });
  return ok({ ended: true }, req);
});
