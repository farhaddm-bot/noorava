import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { deleteMenuItem, listMenus, upsertMenuItem } from "@/modules/cms/cms.service";
import { menuItemSchema, zodIssues } from "@/modules/office6/validators";

/** Navigation menus — read `content.view`, write `content.menu.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.view");
  return ok(await listMenus(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.menu.manage");
  const parsed = menuItemSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await upsertMenuItem(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});

export const DELETE = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.menu.manage");
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw errors.validation("id required");
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await deleteMenuItem(id, { userId: actor.userId }, meta), req);
});
