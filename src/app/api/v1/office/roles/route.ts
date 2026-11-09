import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requirePermissionApi } from "@/lib/auth/guards";

/** Role catalog with permission codes — `user.view` (admin surfaces read it). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.view");
  const roles = await db.role.findMany({
    where: { deletedAt: null },
    include: {
      permissions: { include: { permission: { select: { code: true, family: true } } } },
      _count: { select: { userRoles: true } },
    },
    orderBy: [{ portal: "asc" }, { code: "asc" }],
  });
  return ok(
    roles.map((r) => ({
      id: r.id,
      code: r.code,
      nameFa: r.nameFa,
      descriptionFa: r.descriptionFa,
      portal: r.portal,
      isSystem: r.isSystem,
      permissionCount: r.permissions.length,
      permissions: r.permissions.map((rp) => rp.permission.code),
      userCount: r._count.userRoles,
    })),
    req,
    { meta: { requestId: ctx.requestId } },
  );
});
