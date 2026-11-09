import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { transitionShipment } from "@/modules/shop/shipping.service";
import { shipmentTransitionSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "shipment.manage");
  const parsed = shipmentTransitionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const shipment = await transitionShipment(id, parsed.data.to, parsed.data.note, { userId: actor.userId }, requestMeta(req));
  return ok({ id: shipment.id, status: shipment.status }, req);
});
