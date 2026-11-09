import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { db } from "@/lib/db";
import { requirePermissionApi } from "@/lib/auth/guards";
import { audit } from "@/modules/identity/audit.service";
import { departmentCreateSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";

/** List departments — `user.view` (needed by user admin forms). */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.view");
  const departments = await db.department.findMany({
    where: { deletedAt: null },
    orderBy: { code: "asc" },
  });
  return ok(departments, req);
});

/** Create a department — `department.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "department.manage");
  const parsed = departmentCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  if (await db.department.findUnique({ where: { code: parsed.data.code } })) {
    throw errors.conflict("Department code exists", "این کد واحد سازمانی قبلاً ثبت شده است.");
  }
  const dept = await db.department.create({ data: parsed.data });
  await audit({
    actorUserId: actor.userId,
    roleSnapshot: actor.roles.map((r) => r.code).join(","),
    action: "org.department.created",
    entityType: "Department",
    entityId: dept.id,
    after: { code: dept.code, nameFa: dept.nameFa },
    requestId: ctx.requestId,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return ok(dept, req, { status: 201 });
});
