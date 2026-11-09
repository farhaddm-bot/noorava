import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { computeWidgets, getUserWidgets } from "@/modules/dashboard/admin.service";

/** §10 admin dashboard — org-wide KPIs, permission-filtered widgets (D-034). */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "admin.dashboard.view");
  const widgets = await getUserWidgets(actor.userId, actor.permissions);
  const kpis = await computeWidgets(widgets.selected, actor.permissions, actor.userId);
  return ok({ widgets: { available: widgets.available, selected: widgets.selected }, kpis }, req);
});
