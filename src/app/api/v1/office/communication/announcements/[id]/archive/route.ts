import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { archiveAnnouncement } from "@/modules/communication/communication.service";

/** Archive an announcement — `announcement.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "announcement.manage");
  const { id } = await ctx.params as { id: string };
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await archiveAnnouncement(id, { userId: actor.userId }, meta), req);
});
