import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { transitionTask } from "@/modules/tasks/tasks.service";
import { taskTransitionSchema, zodIssues } from "@/modules/office6/validators";

/** Task status transition — creator/assignee/escalation target or `task.close`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.view");
  const { id } = await ctx.params as { id: string };
  const parsed = taskTransitionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await transitionTask(id, parsed.data.toStatus, actor, meta), req);
});
