import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { actOnTransaction } from "@/modules/finance/transactions.service";
import { txnApproveSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

/**
 * Approve/reject (STAGE 5 §4) — `finance.transaction.approve`.
 * SoD enforced in the service: creator never approves; approvers distinct;
 * configurable thresholds + CEO requirement.
 */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.transaction.approve");
  const parsed = txnApproveSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await actOnTransaction(
    id,
    parsed.data.decision,
    parsed.data.note,
    { userId: actor.userId },
    { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) },
  );
  return ok(row, req);
});
