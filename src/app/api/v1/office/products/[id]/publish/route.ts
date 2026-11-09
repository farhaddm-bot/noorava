import { ok, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { publishProduct } from "@/modules/shop/products.service";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "product.publish");
  const product = await publishProduct(id, { userId: actor.userId }, requestMeta(req));
  return ok({ id: product.id, status: product.status, publishedAt: product.publishedAt }, req);
});
