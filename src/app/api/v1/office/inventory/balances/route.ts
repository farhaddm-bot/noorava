import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { listBalances } from "@/modules/shop/inventory.service";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "inventory.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(200, Math.max(5, Number(sp.get("pageSize") ?? 25)));
  const result = await listBalances({
    q: sp.get("q") ?? undefined,
    warehouseId: sp.get("warehouseId") ?? undefined,
    lowOnly: sp.get("low") === "1",
    page, pageSize,
  });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});
