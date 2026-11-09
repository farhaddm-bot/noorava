import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { updateEventStatus } from "@/modules/calendar/calendar.service";
import { eventStatusSchema, zodIssues } from "@/modules/office6/validators";

/** Event status (planned/confirmed/done/cancelled) — `calendar.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "calendar.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = eventStatusSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await updateEventStatus(id, parsed.data.status, { userId: actor.userId }, meta), req);
});
