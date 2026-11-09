import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { transitionOrder } from "@/modules/shop/orders.service";
import { orderTransitionSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  const parsed = orderTransitionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await requirePermissionApi(req, actor, parsed.data.to === "cancelled" ? "order.cancel" : "order.manage");
  const order = await transitionOrder(id, parsed.data.to, parsed.data.note, { userId: actor.userId }, requestMeta(req));
  return ok({ id: order!.id, status: order!.status }, req);
});
