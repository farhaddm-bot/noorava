import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getDonorDetail, updateDonor } from "@/modules/donations/donors.service";
import { donorUpdateSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donor.view");
  return ok(await getDonorDetail(id), req);
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donor.update");
  const parsed = donorUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const updated = await updateDonor(
    id,
    parsed.data,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(updated, req);
});
