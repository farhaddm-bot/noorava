import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { assignRole, revokeRole } from "@/modules/identity/users.service";
import { assignRoleSchema, revokeRoleSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { requirePermissionApi } from "@/lib/auth/guards";

/** Assign a role (with scope) to a user — `user.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.manage");
  const { id } = await ctx.params;
  const parsed = assignRoleSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await assignRole(
    id,
    parsed.data.roleId,
    parsed.data.scopeType,
    parsed.data.scopeId,
    actor.userId,
    actor.roles.map((r) => r.code),
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ assigned: true }, req, { status: 201 });
});

/** Revoke a role from a user — `user.manage`. */
export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.manage");
  const { id } = await ctx.params;
  const body = (await readJson(req)) as Record<string, unknown>;
  const parsed = revokeRoleSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("roleId required", zodIssues(parsed.error));
  await revokeRole(
    id,
    parsed.data.roleId,
    actor.userId,
    actor.roles.map((r) => r.code),
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ revoked: true }, req);
});
