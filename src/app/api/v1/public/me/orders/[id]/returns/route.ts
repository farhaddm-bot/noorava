import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateApi } from "@/lib/auth/guards";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { requestReturn } from "@/modules/shop/orders.service";
import { returnRequestSchema, zodIssues } from "@/modules/shop/validators";
import { getClientIp } from "@/lib/http";

type Ctx = { params: { id: string } };

/** Customer files a return request on their OWN delivered order (§7). */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateApi("public");
  await requirePermissionApi(req, actor, "order.own.view");
  const parsed = returnRequestSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  // Ownership guard: the order must belong to the requesting user.
  const { db } = await import("@/lib/db");
  const order = await db.order.findUnique({ where: { id }, select: { userId: true } });
  if (!order) throw errors.notFound("Order not found");
  if (order.userId !== actor.userId) {
    throw errors.business("This order does not belong to your account", "این سفارش متعلق به حساب شما نیست.");
  }
  const ret = await requestReturn(id, parsed.data, actor.userId, {
    ip: getClientIp(req), userAgent: req.headers.get("user-agent") ?? "unknown", requestId: req.headers.get("x-request-id") ?? "",
  });
  return ok({ id: ret.id, returnNo: ret.returnNo, status: ret.status }, req, { status: 201 });
});
