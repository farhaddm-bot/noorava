import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { setUserWidgets } from "@/modules/dashboard/admin.service";
import { widgetsSchema, zodIssues } from "@/modules/office6/validators";

/** Configure own dashboard widgets (within entitlement) — `admin.dashboard.view`. */
export const PUT = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "admin.dashboard.view");
  const parsed = widgetsSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(await setUserWidgets(actor.userId, parsed.data.widgets, actor.permissions), req);
});
