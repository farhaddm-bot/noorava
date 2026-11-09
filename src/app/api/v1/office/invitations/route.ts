import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { inviteStaffUser, listInvitations } from "@/modules/identity/users.service";
import { inviteSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { requirePermissionApi } from "@/lib/auth/guards";

/** Pending + past invitations — `user.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.manage");
  return ok(await listInvitations(), req);
});

/** Invite an internal employee — `user.manage`. Returns the one-time link. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.manage");
  const parsed = inviteSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await inviteStaffUser(
    parsed.data,
    actor.userId,
    actor.roles.map((r) => r.code),
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok(result, req, { status: 201 });
});
