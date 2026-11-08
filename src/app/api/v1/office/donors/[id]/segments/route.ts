import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addDonorToSegment, removeDonorFromSegment } from "@/modules/donations/donors.service";
import { segmentMemberSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

/** Add donor to segment — `donor.segment.manage`. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donor.segment.manage");
  const parsed = segmentMemberSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const member = await addDonorToSegment(
    id,
    parsed.data.donorProfileId,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(member, req, { status: 201 });
});

/** Remove donor from segment. */
export const DELETE = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donor.segment.manage");
  const sp = new URL(req.url).searchParams;
  const donorProfileId = sp.get("donorProfileId") ?? "";
  if (!donorProfileId) throw errors.validation("donorProfileId required");
  const res = await removeDonorFromSegment(
    id,
    donorProfileId,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(res, req);
});
