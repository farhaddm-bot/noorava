import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createShipment, listShipments } from "@/modules/shop/shipping.service";
import { shipmentCreateSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";
import { z } from "zod";

const createBody = z.object({ orderId: z.string().min(10), methodId: z.string().min(10).optional(), notes: z.string().max(500).optional() });

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "shipment.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(200, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listShipments({ status: sp.get("status") ?? undefined, page, pageSize });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "shipment.manage");
  const parsed = createBody.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const shipment = await createShipment(parsed.data.orderId, { methodId: parsed.data.methodId, notes: parsed.data.notes }, { userId: actor.userId }, requestMeta(req));
  return ok({ id: shipment.id, shipmentNo: shipment.shipmentNo, trackingNumber: shipment.trackingNumber, status: shipment.status }, req, { status: 201 });
});
