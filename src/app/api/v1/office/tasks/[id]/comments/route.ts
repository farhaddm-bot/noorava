import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addComment } from "@/modules/tasks/tasks.service";
import { taskCommentSchema, zodIssues } from "@/modules/office6/validators";

/** Comment on a task (notifies the assignee) — `task.view` + ownership check. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.view");
  const { id } = await ctx.params as { id: string };
  const parsed = taskCommentSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await addComment(id, parsed.data.bodyFa, { userId: actor.userId }, meta), req, { status: 201 });
});
