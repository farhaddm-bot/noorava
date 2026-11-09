import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { logInteraction } from "@/modules/people/people.service";
import { interactionSchema, zodIssues } from "@/modules/people/validators";

/** Interaction / contact / visit record — `person.update`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const { id } = await ctx.params as { id: string };
  const parsed = interactionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await logInteraction(
    id,
    parsed.data.kind,
    parsed.data.summary,
    { caseId: parsed.data.caseId, isInternal: parsed.data.isInternal, occurredAt: parsed.data.occurredAt },
    actor.userId,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ id: row.id }, req, { status: 201 });
});
