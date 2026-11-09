import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createDisbursement, listDisbursements, caseDisbursementHeadroom } from "@/modules/finance/disbursements.service";
import { disbursementCreateSchema, zodIssues } from "@/modules/finance/validators";

/**
 * Support disbursements (STAGE 5 §5) — read `ledger.view`,
 * create `finance.disbursement.create`.
 */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  const sp = new URL(req.url).searchParams;
  const caseId = sp.get("caseId") ?? undefined;
  if (sp.get("headroom") && caseId) {
    return ok(await caseDisbursementHeadroom(caseId), req);
  }
  const result = await listDisbursements({
    caseId,
    status: sp.get("status") ?? undefined,
    page: Math.max(1, Number(sp.get("page") ?? 1)),
    pageSize: Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20))),
  });
  return ok(result.rows, req, { meta: { total: result.total, requestId: req.headers.get("x-request-id") } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.disbursement.create");
  const parsed = disbursementCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await createDisbursement(parsed.data, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req, { status: 201 });
});
