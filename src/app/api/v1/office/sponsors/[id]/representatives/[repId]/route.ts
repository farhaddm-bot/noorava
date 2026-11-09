import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { revokeRepresentative } from "@/modules/donations/sponsors.service";

type Ctx = { params: { id: string; repId: string } };

/** Revoke a representative — kills their scoped sponsor role immediately. */
export const DELETE = route(async (req, ctx: Ctx) => {
  const { id, repId } = await ctx.params as { id: string, repId: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "sponsorship.manage");
  const res = await revokeRepresentative(
    id,
    repId,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(res, req);
});
