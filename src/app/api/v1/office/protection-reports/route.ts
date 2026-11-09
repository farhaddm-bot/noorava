import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { protectionReports } from "@/modules/cases/reports.service";

/** Protection reports — `report.view`; aggregates only (anonymized). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "report.view");
  const data = await protectionReports({ userId: actor.userId, roles: actor.roles });
  return ok(data, req, { meta: { requestId: ctx.requestId } });
});
