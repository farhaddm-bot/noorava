import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { runDueCharges } from "@/modules/donations/recurring.service";

/**
 * Trigger the recurring charge runner — `recurring.manage`.
 * `force` processes due-independent plans (tests/manual retries), audited.
 */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "recurring.manage");
  const body = (await readJson(req).catch(() => ({}))) as { force?: boolean };
  const summary = await runDueCharges(
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
    body.force === true,
  );
  return ok(summary, req);
});
