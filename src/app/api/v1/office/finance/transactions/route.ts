import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent, getRequestId } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createTransaction, listTransactions, requiredApprovals, approvalPolicy } from "@/modules/finance/transactions.service";
import { txnCreateSchema, zodIssues } from "@/modules/finance/validators";

/** Financial transactions — read `ledger.view`, create `finance.transaction.create`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  const sp = new URL(req.url).searchParams;
  const parsed = {
    kind: sp.get("kind") ?? undefined,
    status: sp.get("status") ?? undefined,
    q: sp.get("q") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    page: Math.max(1, Number(sp.get("page") ?? 1)),
    pageSize: Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20))),
  };
  const result = await listTransactions(parsed);
  return ok(result.rows, req, { meta: { page: parsed.page, pageSize: parsed.pageSize, total: result.total, requestId: getRequestId(req) } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.transaction.create");
  const body = (await readJson(req)) as Record<string, unknown>;
  const parsed = txnCreateSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  const row = await createTransaction(parsed.data, { userId: actor.userId }, meta, { autoSubmit: body.autoSubmit === true });
  const policy = await approvalPolicy();
  return ok(
    { ...row, requiredApprovals: requiredApprovals(row.amountToman, row.kind, policy) },
    req,
    { status: 201 },
  );
});

