import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { addAssessment } from "@/modules/cases/cases.service";
import { assessmentSchema, zodIssues } from "@/modules/people/validators";

/** Record a social/document/financial assessment — `case.assess` (P3 content). */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const parsed = assessmentSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await addAssessment(
    id,
    parsed.data.kind,
    { needsSummary: parsed.data.needsSummary, recommendation: parsed.data.recommendation, result: parsed.data.result },
    { userId: actor.userId, permissions: actor.permissions, roles: actor.roles },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ id: row.id }, req, { status: 201 });
});
