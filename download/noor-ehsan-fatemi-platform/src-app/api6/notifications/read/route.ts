import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { markRead } from "@/modules/notifications/center.service";

/** Mark own notifications read (ids or all). */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const body = (await readJson(req)) as { ids?: string[]; all?: boolean };
  const result = await markRead(actor.userId, Array.isArray(body.ids) ? body.ids : [], body.all === true);
  return ok(result, req);
});
