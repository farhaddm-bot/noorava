import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { financeDashboard } from "@/modules/finance/dashboard.service";

/** Financial dashboard (STAGE 5 §7) — `ledger.view`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  return ok(await financeDashboard(), req);
});
