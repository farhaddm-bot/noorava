import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listPeriods, createPeriod } from "@/modules/finance/transactions.service";
import { periodCreateSchema, zodIssues } from "@/modules/finance/validators";

/** Accounting periods — read `ledger.view`, write `finance.period.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  return ok(await listPeriods(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.period.manage");
  const parsed = periodCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await createPeriod(parsed.data, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req, { status: 201 });
});
