import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { auditorOverview } from "@/modules/finance/audit-findings.service";

/** Auditor portal overview (STAGE 5 §10, read-only) — `finance.audit.view`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.audit.view");
  return ok(await auditorOverview(), req);
});
