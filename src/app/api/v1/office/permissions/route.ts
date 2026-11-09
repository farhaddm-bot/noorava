import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requirePermissionApi } from "@/lib/auth/guards";

/** Permission registry (RBAC_MATRIX source of truth, seeded). */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.view");
  const permissions = await db.permission.findMany({
    where: { deletedAt: null },
    orderBy: [{ family: "asc" }, { code: "asc" }],
  });
  return ok(permissions, req);
});
