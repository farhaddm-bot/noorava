import { ok, route } from "@/lib/http";
import { authenticateApi } from "@/lib/auth/guards";
import { requirePermissionApi } from "@/lib/auth/guards";
import { getOwnOrder } from "@/modules/shop/orders.service";

type Ctx = { params: { id: string } };

export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateApi("public");
  await requirePermissionApi(req, actor, "order.own.view");
  return ok(await getOwnOrder(actor.userId, id), req);
});
