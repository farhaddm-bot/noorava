import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { syncPendingPostings, unpostedCount } from "@/modules/finance/posting.service";
import { safeSyncDisbursements } from "@/modules/finance/disbursements.service";

/** Posting sync (STAGE 5 §1 traceability back-fill) — `finance.sync.run`. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.sync.run");
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  const result = await syncPendingPostings(meta, actor.userId);
  const disbursements = await safeSyncDisbursements(meta);
  const remaining = await unpostedCount();
  return ok({ ...result, disbursementFixes: disbursements, remainingUnposted: remaining }, req);
});

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  return ok({ remainingUnposted: await unpostedCount() }, req);
});
