import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createPage, listPages } from "@/modules/cms/cms.service";
import { pageSchema, zodIssues } from "@/modules/office6/validators";

/** CMS pages/articles/news/stories — read `content.view`, create `content.create`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.view");
  const sp = new URL(req.url).searchParams;
  return ok(await listPages({ kind: sp.get("kind") ?? undefined, status: sp.get("status") ?? undefined, q: sp.get("q") ?? undefined }), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.create");
  const parsed = pageSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await createPage(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
