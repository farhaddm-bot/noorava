import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { createStaffUser, listUsers } from "@/modules/identity/users.service";
import { createStaffUserSchema, listUsersQuery, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { requirePermissionApi } from "@/lib/auth/guards";

/** List users — permission `user.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.view");
  const parsed = listUsersQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) throw errors.validation("Invalid query");
  const result = await listUsers(parsed.data);
  return ok(result.rows, req, {
    meta: { page: parsed.data.page, pageSize: parsed.data.pageSize, total: result.total, requestId: ctx.requestId },
  });
});

/** Create a staff user — permission `user.manage`. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "user.manage");
  const parsed = createStaffUserSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await createStaffUser(parsed.data, actor.userId, {
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    requestId: req.headers.get("x-request-id") ?? "",
  });
  return ok(result, req, { status: 201 });
});
