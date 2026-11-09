import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { removeSkill } from "@/modules/hr/employees.service";

/** Remove an employee skill — `employee.skill.manage`. */
export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.skill.manage");
  const { id, skillId } = await ctx.params as { id: string; skillId: string };
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await removeSkill(id, skillId, { userId: actor.userId }, meta), req);
});
