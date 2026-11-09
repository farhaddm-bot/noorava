import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { revokeInvitation } from "@/modules/identity/users.service";
import { requirePermissionApi } from "@/lib/auth/guards";

/** Revoke a pending invitation — `user.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.manage");
  const { id } = await ctx.params;
  await revokeInvitation(
    id,
    actor.userId,
    actor.roles.map((r) => r.code),
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ revoked: true }, req);
});
