import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listBanners, upsertBanner } from "@/modules/cms/cms.service";
import { bannerSchema, zodIssues } from "@/modules/office6/validators";

/** Banners — read `content.view`, write `content.banner.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.view");
  return ok(await listBanners(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.banner.manage");
  const body = (await readJson(req)) as Record<string, unknown>;
  const parsed = bannerSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await upsertBanner(typeof body.id === "string" ? body.id : undefined, parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
