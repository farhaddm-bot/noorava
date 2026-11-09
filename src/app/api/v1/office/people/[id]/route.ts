import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getPerson, updatePerson } from "@/modules/people/people.service";
import { personUpdateSchema, zodIssues } from "@/modules/people/validators";

export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.view");
  const { id } = await ctx.params as { id: string };
  const canSeeNationalId = actor.permissions.has("beneficiary.sensitive.view");
  // P3 access is logged for the auditor trail (SECURITY §5)
  if (canSeeNationalId) {
    const { audit } = await import("@/modules/identity/audit.service");
    await audit({
      actorUserId: actor.userId,
      roleSnapshot: actor.roles.map((r) => r.code).join(","),
      action: "person.sensitive.viewed",
      entityType: "Person",
      entityId: id,
      requestId: ctx.requestId,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
    });
  }
  return ok(await getPerson(id, canSeeNationalId), req, { meta: { requestId: ctx.requestId } });
});

export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const { id } = await ctx.params as { id: string };
  const parsed = personUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await updatePerson(
    id,
    { ...parsed.data, phone: parsed.data.phone || undefined },
    actor.userId,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok(result, req);
});
