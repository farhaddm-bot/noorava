import { ok, route } from "@/lib/http";
import { authenticateApi } from "@/lib/auth/guards";
import { requirePermissionApi } from "@/lib/auth/guards";
import { listOwnOrders } from "@/modules/shop/orders.service";

export const GET = route(async (req) => {
  const actor = await authenticateApi("public");
  await requirePermissionApi(req, actor, "order.own.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listOwnOrders(actor.userId, page, pageSize);
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});
