import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { messageHistory } from "@/modules/communication/communication.service";

/** Outbound message history + delivery status — `message.history.view`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "message.history.view");
  const sp = new URL(req.url).searchParams;
  const result = await messageHistory({
    channel: sp.get("channel") ?? undefined,
    status: sp.get("status") ?? undefined,
    kind: sp.get("kind") ?? undefined,
    page: Math.max(1, Number(sp.get("page") ?? 1)),
    pageSize: Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 30))),
  });
  return ok(result.rows, req, { meta: { total: result.total, requestId: req.headers.get("x-request-id") ?? "" } });
});
