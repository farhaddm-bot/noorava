import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addTag, removeTag } from "@/modules/people/people.service";
import { tagSchema, zodIssues } from "@/modules/people/validators";

export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const { id } = await ctx.params as { id: string };
  const parsed = tagSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(
    await addTag(id, parsed.data.tag, actor.userId, { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId }),
    req,
    { status: 201 },
  );
});

export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const { id } = await ctx.params as { id: string };
  const body = (await readJson(req)) as { tagId?: string };
  if (!body.tagId) throw errors.validation("tagId required");
  await removeTag(id, body.tagId, actor.userId, { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId });
  return ok({ removed: true }, req);
});
