import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { audit } from "@/modules/identity/audit.service";
import { z } from "zod";

const reviewSchema = z.strictObject({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(500).optional(),
});

/** List profile-update requests from the portal — `person.view`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.view");
  const status = new URL(req.url).searchParams.get("status") ?? "pending";
  const rows = await db.personUpdateRequest.findMany({
    where: { status },
    include: { person: { select: { firstName: true, lastName: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return ok(
    rows.map((r) => ({
      id: r.id,
      personId: r.personId,
      personName: `${r.person.firstName} ${r.person.lastName}`,
      payload: JSON.parse(r.payloadJson || "{}"),
      note: r.note,
      status: r.status,
      createdAt: r.createdAt,
    })),
    req,
  );
});

/** Review a request: apply the change or reject — `person.update`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const sp = new URL(req.url).searchParams;
  const id = sp.get("id");
  if (!id) throw errors.validation("id query param required");
  const parsed = reviewSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload");
  const request = await db.personUpdateRequest.findUnique({ where: { id } });
  if (!request || request.status !== "pending") throw errors.notFound("Request not found or already reviewed");
  const payload = JSON.parse(request.payloadJson || "{}") as Record<string, string>;
  if (parsed.data.decision === "approved") {
    await db.person.update({
      where: { id: request.personId },
      data: {
        ...(payload.phone !== undefined && payload.phone !== "" ? { phone: payload.phone } : {}),
        ...(payload.email !== undefined && payload.email !== "" ? { email: payload.email } : {}),
        ...(payload.address !== undefined ? { address: payload.address } : {}),
        ...(payload.preferredChannel !== undefined && payload.preferredChannel !== "" ? { preferredChannel: payload.preferredChannel } : {}),
      },
    });
  }
  await db.personUpdateRequest.update({
    where: { id },
    data: { status: parsed.data.decision === "approved" ? "approved" : "rejected", reviewedById: actor.userId, reviewedAt: new Date(), note: parsed.data.note },
  });
  await audit({
    actorUserId: actor.userId,
    action: `person.update_request.${parsed.data.decision}`,
    entityType: "PersonUpdateRequest",
    entityId: id,
    after: { fields: Object.keys(payload) },
    requestId: ctx.requestId,
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return ok({ reviewed: true }, req);
});
