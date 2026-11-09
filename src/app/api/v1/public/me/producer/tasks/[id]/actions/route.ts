import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateApi } from "@/lib/auth/guards";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { producerTaskAction } from "@/modules/shop/producers.service";
import { producerTaskActionSchema, zodIssues } from "@/modules/shop/validators";
import { getClientIp } from "@/lib/http";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateApi("public");
  await requirePermissionApi(req, actor, "producer.own.task.manage");
  const parsed = producerTaskActionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const { action, ...rest } = parsed.data;
  const task = await producerTaskAction(actor, id, action, rest, {
    ip: getClientIp(req), userAgent: req.headers.get("user-agent") ?? "unknown", requestId: req.headers.get("x-request-id") ?? "",
  });
  return ok({ id: task.id, status: task.status, progressPercent: task.progressPercent }, req);
});
