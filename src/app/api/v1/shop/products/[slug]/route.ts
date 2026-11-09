import { ok, route } from "@/lib/http";
import { storefrontProduct } from "@/modules/shop/storefront.service";

type Ctx = { params: { slug: string } };

export const GET = route(async (req, ctx: Ctx) => {
  const { slug } = await ctx.params as { slug: string };
  return ok(await storefrontProduct(slug), req);
});
