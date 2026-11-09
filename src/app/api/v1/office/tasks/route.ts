import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createTask, listTasks } from "@/modules/tasks/tasks.service";
import { taskCreateSchema, zodIssues } from "@/modules/office6/validators";

/** Tasks — read `task.view` (mine=1 filters to own), create `task.create`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.view");
  const sp = new URL(req.url).searchParams;
  const mine = sp.get("mine") === "1";
  const result = await listTasks({
    q: sp.get("q") ?? undefined,
    status: sp.get("status") ?? undefined,
    priority: sp.get("priority") ?? undefined,
    assigneeUserId: mine ? actor.userId : sp.get("assigneeUserId") ?? undefined,
    relatedEntityType: sp.get("relatedEntityType") ?? undefined,
    overdue: sp.get("overdue") === "1",
    page: Math.max(1, Number(sp.get("page") ?? 1)),
    pageSize: Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20))),
  });
  return ok(result.rows, req, { meta: { total: result.total, requestId: req.headers.get("x-request-id") ?? "" } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.create");
  const parsed = taskCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await createTask(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
