import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { endMembership, updateMemberRelation } from "@/modules/people/households.service";
import { householdMemberUpdateSchema, zodIssues } from "@/modules/people/validators";

/** Update a member's relation/kind — `household.manage`. */
export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "household.manage");
  const { memberId } = await ctx.params as { memberId: string };
  const parsed = householdMemberUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await updateMemberRelation(memberId, parsed.data.relation, parsed.data.isHead, actor.userId, {
    ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId,
  });
  return ok({ updated: true }, req);
});

/** End a membership (history kept) — `household.manage`. */
export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "household.manage");
  const { memberId } = await ctx.params as { memberId: string };
  await endMembership(memberId, actor.userId, { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId });
  return ok({ ended: true }, req);
});
