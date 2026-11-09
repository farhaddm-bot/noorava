import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addReminder } from "@/modules/tasks/tasks.service";
import { taskReminderSchema, zodIssues } from "@/modules/office6/validators";

/** Schedule a task reminder — `task.view` + ownership enforced in service. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.view");
  const { id } = await ctx.params as { id: string };
  const parsed = taskReminderSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await addReminder(id, parsed.data.remindAt, { userId: actor.userId }, meta), req, { status: 201 });
});
