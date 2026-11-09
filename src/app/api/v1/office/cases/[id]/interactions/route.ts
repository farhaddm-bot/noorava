import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { logInteraction } from "@/modules/people/people.service";
import { interactionSchema, zodIssues } from "@/modules/people/validators";

/** Visit / contact records tied to a case — `case.update`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const c = await db.supportCase.findUnique({ where: { id }, select: { beneficiary: { select: { personId: true } } } });
  if (!c) throw errors.notFound();
  const parsed = interactionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await logInteraction(
    c.beneficiary.personId,
    parsed.data.kind,
    parsed.data.summary,
    { caseId: id, isInternal: parsed.data.isInternal, occurredAt: parsed.data.occurredAt },
    actor.userId,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ id: row.id }, req, { status: 201 });
});
