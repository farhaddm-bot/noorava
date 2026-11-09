import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createCampaign, listCampaigns } from "@/modules/donations/campaigns.service";
import { campaignCreateSchema, zodIssues } from "@/modules/donations/validators";

/** Campaign list with live progress — `campaign.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "campaign.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listCampaigns({ status: sp.get("status") ?? undefined, q: sp.get("q") ?? undefined, page, pageSize });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total, requestId: ctx.requestId } });
});

/** Create a draft campaign — `campaign.create`. Owner = creator (SoD at publish). */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "campaign.create");
  const parsed = campaignCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const campaign = await createCampaign(
    parsed.data,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(campaign, req, { status: 201 });
});
