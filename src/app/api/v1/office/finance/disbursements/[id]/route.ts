import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { actOnDisbursement } from "@/modules/finance/disbursements.service";
import { disbursementActionSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

const ACTION_PERM: Record<string, string> = {
  approve: "finance.disbursement.approve",
  reject: "finance.disbursement.approve",
  pay: "finance.disbursement.pay",
  cancel: "finance.disbursement.create",
};

/** Disbursement lifecycle actions with per-action permissions (SoD in service). */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  const parsed = disbursementActionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const perm = ACTION_PERM[parsed.data.action]!;
  await requirePermissionApi(req, actor, perm);
  const row = await actOnDisbursement(id, parsed.data.action, parsed.data, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req);
});
