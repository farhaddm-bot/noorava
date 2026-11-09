import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { reassignTask } from "@/modules/tasks/tasks.service";
import { taskReassignSchema, zodIssues } from "@/modules/office6/validators";

/** (Re)assign a task — `task.create` (creators/dispatchers). */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.create");
  const { id } = await ctx.params as { id: string };
  const parsed = taskReassignSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await reassignTask(id, parsed.data.assigneeUserId || null, { userId: actor.userId }, meta), req);
});
