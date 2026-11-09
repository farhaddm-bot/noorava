import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { updateAccount } from "@/modules/finance/transactions.service";
import { accountUpdateSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

export const PATCH = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.account.manage");
  const parsed = accountUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await updateAccount(id, parsed.data, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req);
});
