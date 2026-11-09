import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addMember } from "@/modules/people/households.service";
import { householdMemberSchema, zodIssues } from "@/modules/people/validators";

/** Add a member — duplicate-membership guards live in the service. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "household.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = householdMemberSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(
    await addMember(id, parsed.data.personId, parsed.data.relation, parsed.data.isHead, actor.userId, {
      ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId,
    }),
    req,
    { status: 201 },
  );
});
