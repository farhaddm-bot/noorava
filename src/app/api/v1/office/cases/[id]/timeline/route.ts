import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { getCaseTimeline } from "@/modules/cases/cases.service";

/** Case timeline — `case.view` + scope. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "case.view");
  const { id } = await ctx.params as { id: string };
  const events = await getCaseTimeline(id, { userId: actor.userId, roles: actor.roles });
  return ok(events, req, { meta: { requestId: ctx.requestId } });
});
