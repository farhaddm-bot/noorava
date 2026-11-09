import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { productionOverview } from "@/modules/production/production.service";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "production.view");
  return ok(await productionOverview(), req);
});
