import { ok, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { disablePortal, enablePortal } from "@/modules/shop/producers.service";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

/** Enable the producer portal — returns the one-time password-set token ONCE. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "producer.manage");
  const result = await enablePortal(id, { userId: actor.userId }, requestMeta(req));
  return ok({ producerId: result.producer.id, portalEnabled: true, portalToken: result.portalToken, tokenNote: "یک‌بارمصرف — فقط همین یک بار نمایش داده می‌شود" }, req, { status: 201 });
});

export const DELETE = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "producer.manage");
  const producer = await disablePortal(id, { userId: actor.userId }, requestMeta(req));
  return ok({ producerId: producer.id, portalEnabled: false }, req);
});
