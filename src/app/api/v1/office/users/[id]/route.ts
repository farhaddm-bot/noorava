import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import {
  getUserDetail,
  setUserStatus,
  updateMembershipDepartment,
} from "@/modules/identity/users.service";
import { statusActionSchema, departmentAssignSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { requirePermissionApi } from "@/lib/auth/guards";
import { audit } from "@/modules/identity/audit.service";

/** User detail incl. effective permissions, sessions, login history — `user.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.view");
  const { id } = await ctx.params;
  const detail = await getUserDetail(id);
  return ok(detail, req, { meta: { requestId: ctx.requestId } });
});

/** Status transition (activate/deactivate/suspend) — `user.manage`. */
export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.manage");
  const { id } = await ctx.params;
  const body = (await readJson(req)) as Record<string, unknown>;
  const meta = {
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    requestId: ctx.requestId,
    actorRoleCodes: actor.roles.map((r) => r.code),
  };

  if (body.action) {
    const parsed = statusActionSchema.safeParse(body);
    if (!parsed.success) throw errors.validation("Invalid action", zodIssues(parsed.error));
    const result = await setUserStatus(id, parsed.data.action, actor.userId, meta.actorRoleCodes, meta);
    return ok(result, req);
  }
  if ("departmentId" in body) {
    const parsed = departmentAssignSchema.safeParse(body);
    if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
    await updateMembershipDepartment(id, parsed.data.departmentId, actor.userId, meta.actorRoleCodes, meta);
    return ok({ updated: true }, req);
  }
  // Permission-denial audit for unknown mutations on this guarded resource
  await audit({
    actorUserId: actor.userId,
    roleSnapshot: meta.actorRoleCodes.join(","),
    action: "office.users.patch.invalid",
    entityType: "User",
    entityId: id,
    success: false,
    requestId: ctx.requestId,
    ip: meta.ip,
  });
  throw errors.validation("Nothing to update: provide action or departmentId");
});
