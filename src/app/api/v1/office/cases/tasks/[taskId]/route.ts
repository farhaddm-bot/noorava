import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { completeTask } from "@/modules/cases/cases.service";

/** Complete a follow-up task — `case.update`. */
export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { taskId } = await ctx.params as { taskId: string };
  await completeTask(taskId, { userId: actor.userId, permissions: actor.permissions }, {
    ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId,
  });
  return ok({ done: true }, req);
});
