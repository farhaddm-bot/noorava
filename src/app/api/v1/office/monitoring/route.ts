import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { monitoringConsole } from "@/modules/monitoring/monitoring.service";

/** Monitoring console (§9): security, integrations, system, backups, jobs — `system.health.view`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "system.health.view");
  return ok(await monitoringConsole(), req);
});
