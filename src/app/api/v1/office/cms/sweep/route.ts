import { ok, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { runContentSweep } from "@/modules/cms/cms.service";
import { runJob } from "@/modules/monitoring/monitoring.service";

/** Publish due scheduled content — `content.review` (editorial) or the CMS sweep job. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.review");
  const result = await runJob("cms_sweep", () => runContentSweep(actor.userId), actor.userId);
  return ok(result, req);
});
