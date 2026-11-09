import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getPage, updatePage } from "@/modules/cms/cms.service";
import { pageUpdateSchema, zodIssues } from "@/modules/office6/validators";

/** Page detail/update — update requires `content.update` (resets to draft). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.view");
  const { id } = await ctx.params as { id: string };
  return ok(await getPage(id), req);
});

export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.update");
  const { id } = await ctx.params as { id: string };
  const parsed = pageUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await updatePage(id, parsed.data, { userId: actor.userId }, meta), req);
});
