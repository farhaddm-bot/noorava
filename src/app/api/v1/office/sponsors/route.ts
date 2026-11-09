import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createSponsor, listSponsors } from "@/modules/donations/sponsors.service";
import { sponsorCreateSchema, zodIssues } from "@/modules/donations/validators";

/** Corporate sponsors — `sponsorship.view` (read) / `sponsorship.manage` (write). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "sponsorship.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listSponsors({ q: sp.get("q") ?? undefined, status: sp.get("status") ?? undefined, page, pageSize });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total, requestId: ctx.requestId } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "sponsorship.manage");
  const parsed = sponsorCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const sponsor = await createSponsor(
    parsed.data,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(sponsor, req, { status: 201 });
});
