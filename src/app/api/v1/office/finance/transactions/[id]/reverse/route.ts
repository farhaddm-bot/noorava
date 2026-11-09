import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { reverseTransaction } from "@/modules/finance/transactions.service";
import { txnReverseSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

/** Reverse a posted transaction (mirror entry) — `finance.transaction.reverse`. */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.transaction.reverse");
  const parsed = txnReverseSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await reverseTransaction(id, parsed.data.reason, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req, { status: 201 });
});
