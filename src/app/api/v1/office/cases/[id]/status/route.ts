import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { transitionCase } from "@/modules/cases/cases.service";
import { caseTransitionSchema, zodIssues } from "@/modules/people/validators";

/** Workflow transition — permission per target enforced in the service. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const parsed = caseTransitionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(
    await transitionCase(
      id,
      parsed.data.toStatus,
      parsed.data.reason,
      { userId: actor.userId, permissions: actor.permissions, roles: actor.roles },
      { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
    ),
    req,
  );
});
