import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { orgChart } from "@/modules/org/org.service";

/** Org chart: department tree + teams + positions + reporting lines — `org.view`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "org.view");
  return ok(await orgChart(), req);
});
