import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { getDashboardStats } from "@/modules/identity/stats.service";

/** Role-aware dashboard aggregates (real queries only). Any office session. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  const stats = await getDashboardStats(actor);
  return ok({ ...stats, roles: actor.roles.map((r) => r.code) }, req, { meta: { requestId: ctx.requestId } });
});
