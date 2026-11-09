import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createTask } from "@/modules/production/production.service";
import { taskCreateSchema, zodIssues } from "@/modules/production/validators";
import { requestMeta } from "@/lib/request-meta";
import { db } from "@/lib/db";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "production.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const status = sp.get("status") ?? undefined;
  const producerId = sp.get("producerId") ?? undefined;
  const where = {
    ...(status ? { status } : {}),
    ...(producerId ? { producerId } : {}),
  };
  const [rows, total] = await Promise.all([
    db.productionTask.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { producer: { include: { person: { select: { firstName: true, lastName: true } } } }, workOrder: { select: { workOrderNo: true, titleFa: true } } },
    }),
    db.productionTask.count({ where }),
  ]);
  return ok(rows, req, { meta: { page, pageSize, total } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "production.manage");
  const parsed = taskCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const task = await createTask(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: task.id, taskNo: task.taskNo }, req, { status: 201 });
});
