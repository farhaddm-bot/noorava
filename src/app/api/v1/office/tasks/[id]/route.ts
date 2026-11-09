import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { getTask } from "@/modules/tasks/tasks.service";

/** Task detail with comments/attachments/reminders — `task.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.view");
  const { id } = await ctx.params as { id: string };
  return ok(await getTask(id), req);
});
