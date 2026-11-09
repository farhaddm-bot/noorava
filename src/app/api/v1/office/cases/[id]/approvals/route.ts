import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { recordApproval } from "@/modules/cases/cases.service";
import { approvalSchema, zodIssues } from "@/modules/people/validators";

/** Record an approval decision — `case.approve`; SoD + high-value L2 rules in service. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const parsed = approvalSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await recordApproval(
    id,
    parsed.data.decision,
    parsed.data.note,
    { userId: actor.userId, permissions: actor.permissions, roles: actor.roles.map((r) => r.code) },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ id: row.id, level: row.level }, req, { status: 201 });
});
