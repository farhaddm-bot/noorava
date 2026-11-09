import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createBankAccount, listBankAccounts, bankBookBalance } from "@/modules/finance/banks.service";
import { bankAccountCreateSchema, zodIssues } from "@/modules/finance/validators";

/** Bank accounts — read `ledger.view`, write `finance.bank.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  const banks = await listBankAccounts();
  const withBalances = await Promise.all(banks.map(async (b) => ({ ...b, bookBalanceToman: await bankBookBalance(b.id) })));
  return ok(withBalances, req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.bank.manage");
  const parsed = bankAccountCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await createBankAccount({ ...parsed.data, sheba: parsed.data.sheba || undefined }, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req, { status: 201 });
});
