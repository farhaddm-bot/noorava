import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { transitionWorkOrder } from "@/modules/production/production.service";
import { workOrderTransitionSchema, zodIssues } from "@/modules/production/validators";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "production.manage");
  const parsed = workOrderTransitionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const order = await transitionWorkOrder(id, parsed.data.to, parsed.data.note, { userId: actor.userId }, requestMeta(req));
  return ok({ id: order.id, status: order.status }, req);
});
