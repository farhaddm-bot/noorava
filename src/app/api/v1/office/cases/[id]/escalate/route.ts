import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { escalateCase } from "@/modules/cases/cases.service";

/** Escalate a case to urgent + notify managers — `case.update`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  return ok(
    await escalateCase(
      id,
      { userId: actor.userId, permissions: actor.permissions, roles: actor.roles },
      { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
    ),
    req,
  );
});
