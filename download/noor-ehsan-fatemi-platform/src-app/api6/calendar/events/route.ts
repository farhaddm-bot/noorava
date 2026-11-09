import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createEvent, listEvents } from "@/modules/calendar/calendar.service";
import { eventSchema, zodIssues } from "@/modules/office6/validators";

/** Calendar events (Jalali presentation in UI) — read `calendar.view`, write `calendar.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "calendar.view");
  const sp = new URL(req.url).searchParams;
  const rows = await listEvents({
    kind: sp.get("kind") ?? undefined,
    status: sp.get("status") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    mine: sp.get("mine") === "1",
  }, actor.userId);
  return ok(rows, req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "calendar.manage");
  const parsed = eventSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await createEvent(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
