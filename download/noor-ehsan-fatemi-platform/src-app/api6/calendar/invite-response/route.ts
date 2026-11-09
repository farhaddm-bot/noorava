import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { respondToInvite } from "@/modules/calendar/calendar.service";
import { inviteResponseSchema, zodIssues } from "@/modules/office6/validators";

/** RSVP to an event invitation (own attendance only) — `calendar.view`. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "calendar.view");
  const body = (await readJson(req)) as Record<string, unknown>;
  const eventId = String(body.eventId ?? "");
  if (!eventId) throw errors.validation("eventId required");
  const parsed = inviteResponseSchema.safeParse({ response: body.response });
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await respondToInvite(eventId, parsed.data.response, { userId: actor.userId }, meta), req);
});
