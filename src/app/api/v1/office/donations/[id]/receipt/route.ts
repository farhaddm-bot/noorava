import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { issueReceipt } from "@/modules/donations/donations.service";

type Ctx = { params: { id: string } };

/** Issue (or return the existing) receipt — `donation.receipt.issue`. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.receipt.issue");
  const receipt = await issueReceipt(
    id,
    actor.userId,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(receipt, req, { status: 201 });
});
