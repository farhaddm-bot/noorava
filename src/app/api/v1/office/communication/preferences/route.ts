import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { getUserPreferences, setUserPreferences } from "@/modules/communication/communication.service";
import { prefsSchema, zodIssues } from "@/modules/office6/validators";

/** Own communication preferences (§6) — any authenticated office user. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  return ok(await getUserPreferences(actor.userId), req);
});

export const PUT = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const parsed = prefsSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await setUserPreferences(actor.userId, parsed.data.prefs, meta), req);
});
