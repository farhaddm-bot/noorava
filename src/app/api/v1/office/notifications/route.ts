import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { listForUser } from "@/modules/notifications/center.service";

/** Own in-app notifications (prioritized) — any authenticated office user. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  const sp = new URL(req.url).searchParams;
  const rows = await listForUser(actor.userId, { onlyUnread: sp.get("unread") === "1" });
  return ok(rows, req);
});
