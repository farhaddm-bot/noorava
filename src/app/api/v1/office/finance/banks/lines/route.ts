import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { suggestMatches, listStatementLines } from "@/modules/finance/banks.service";

/** Statement lines + suggested candidates — `finance.bank.reconcile` (read: ledger.view). */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  const sp = new URL(req.url).searchParams;
  const lineId = sp.get("suggest");
  if (lineId) return ok(await suggestMatches(lineId), req);
  const lines = await listStatementLines(sp.get("bankAccountId") ?? undefined, sp.get("status") ?? undefined, sp.get("importId") ?? undefined);
  return ok(lines, req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.bank.reconcile");
  throw errors.validation("Use /lines/[id]/match or /lines/[id]/ignore");
});
