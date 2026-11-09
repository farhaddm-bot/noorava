import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getCase, updateCase } from "@/modules/cases/cases.service";
import { caseUpdateSchema, zodIssues } from "@/modules/people/validators";
import { audit } from "@/modules/identity/audit.service";

/** Case detail — `case.view`, scope-filtered, P3 masked. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "case.view");
  const { id } = await ctx.params as { id: string };
  const canSeeSensitive = actor.permissions.has("beneficiary.sensitive.view");
  if (canSeeSensitive) {
    await audit({
      actorUserId: actor.userId,
      roleSnapshot: actor.roles.map((r) => r.code).join(","),
      action: "beneficiary.sensitive.viewed",
      entityType: "SupportCase",
      entityId: id,
      requestId: ctx.requestId,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
    });
  }
  return ok(
    await getCase(id, { userId: actor.userId, roles: actor.roles }, canSeeSensitive),
    req,
    { meta: { requestId: ctx.requestId } },
  );
});

/** Edit case fields — `case.update`, optimistic lock. */
export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const parsed = caseUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await updateCase(
    id,
    { userId: actor.userId, permissions: actor.permissions, roles: actor.roles },
    parsed.data,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok(result, req);
});
