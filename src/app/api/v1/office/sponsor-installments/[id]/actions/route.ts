import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { payInstallment, cancelInstallment } from "@/modules/donations/sponsors.service";

type Ctx = { params: { id: string } };

/** Installment actions: pay (creates verified corporate donation) | cancel. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  const meta = { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" };
  const body = (await readJson(req).catch(() => ({}))) as { action?: string };
  if (body.action === "cancel") {
    await requirePermissionApi(req, actor, "installment.manage");
    return ok(await cancelInstallment(id, { userId: actor.userId }, meta), req);
  }
  await requirePermissionApi(req, actor, "installment.manage");
  return ok(await payInstallment(id, { userId: actor.userId }, meta), req);
});
