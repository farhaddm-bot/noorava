import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { auditQuery } from "@/modules/identity/validators";

/** Audit log query — `audit.view`. Read-only by design; nobody can edit rows. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "audit.view");
  const parsed = auditQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) throw errors.validation("Invalid query");
  const { action, actorUserId, success, page, pageSize } = parsed.data;
  const where = {
    ...(action ? { action: { contains: action } } : {}),
    ...(actorUserId ? { actorUserId } : {}),
    ...(success ? { success: success === "true" } : {}),
  };
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      include: { actor: { select: { displayNameFa: true } } },
      orderBy: { at: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return ok(
    rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      success: r.success,
      actorNameFa: r.actor?.displayNameFa ?? "سیستم",
      roleSnapshot: r.roleSnapshot,
      requestId: r.requestId,
      ip: r.ip,
      before: r.beforeJson,
      after: r.afterJson,
      at: r.at,
    })),
    req,
    { meta: { page, pageSize, total, requestId: ctx.requestId } },
  );
});
