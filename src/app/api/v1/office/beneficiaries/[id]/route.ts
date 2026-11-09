import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getBeneficiary, updateBeneficiaryProfile } from "@/modules/beneficiaries/beneficiaries.service";
import { beneficiaryUpdateSchema, zodIssues } from "@/modules/people/validators";
import { audit } from "@/modules/identity/audit.service";

/** Beneficiary detail — `beneficiary.view`, scope-filtered, P3 masked + access-logged. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "beneficiary.view");
  const { id } = await ctx.params as { id: string };
  const canSeeSensitive = actor.permissions.has("beneficiary.sensitive.view");
  if (canSeeSensitive) {
    await audit({
      actorUserId: actor.userId,
      roleSnapshot: actor.roles.map((r) => r.code).join(","),
      action: "beneficiary.sensitive.viewed",
      entityType: "Beneficiary",
      entityId: id,
      requestId: ctx.requestId,
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
    });
  }
  return ok(
    await getBeneficiary(id, { userId: actor.userId, roles: actor.roles, permissions: actor.permissions }, canSeeSensitive),
    req,
    { meta: { requestId: ctx.requestId } },
  );
});

/** Profile update — `beneficiary.update`, optimistic lock via version. */
export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "beneficiary.update");
  const { id } = await ctx.params as { id: string };
  const parsed = beneficiaryUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await updateBeneficiaryProfile(
    id,
    { userId: actor.userId, roles: actor.roles, permissions: actor.permissions },
    parsed.data,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok(result, req);
});
