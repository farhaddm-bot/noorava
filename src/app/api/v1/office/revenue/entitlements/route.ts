import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { listEntitlements } from "@/modules/shop/revenue.service";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "revenue_policy.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(200, Math.max(5, Number(sp.get("pageSize") ?? 25)));
  const result = await listEntitlements({ producerId: sp.get("producerId") ?? undefined, status: sp.get("status") ?? undefined, page, pageSize });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});
