import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { warehouseSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";
import { audit } from "@/modules/identity/audit.service";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "inventory.view");
  const rows = await db.warehouse.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } });
  return ok(rows, req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "inventory.view");
  const parsed = warehouseSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const existing = await db.warehouse.findUnique({ where: { code: parsed.data.code } });
  if (existing) throw errors.conflict("Warehouse code exists", "این کد انبار قبلاً ثبت شده است.");
  const warehouse = await db.warehouse.create({ data: { ...parsed.data, createdById: actor.userId } });
  await audit({ actorUserId: actor.userId, action: "inventory.warehouse_created", entityType: "Warehouse", entityId: warehouse.id, after: { code: warehouse.code }, requestId: requestMeta(req).requestId, ip: requestMeta(req).ip });
  return ok({ id: warehouse.id, code: warehouse.code }, req, { status: 201 });
});
