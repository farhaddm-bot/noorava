import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { decideRefund, processRefund } from "@/modules/donations/donations.service";
import { refundDecideSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

/**
 * Decide or process a refund:
 *   approve/reject → `donation.refund.approve` (SoD: proposer ≠ approver)
 *   process        → `finance.reconciliation.run` lane (finance execution)
 */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  const body = (await readJson(req)) as { action?: string; decision?: string; reason?: string };
  const meta = { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" };
  if (body.action === "process") {
    await requirePermissionApi(req, actor, "finance.reconciliation.run");
    return ok(await processRefund(id, { userId: actor.userId }, meta), req);
  }
  await requirePermissionApi(req, actor, "donation.refund.approve");
  const parsed = refundDecideSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(
    await decideRefund(id, parsed.data.decision, { userId: actor.userId }, parsed.data.reason, meta),
    req,
  );
});
