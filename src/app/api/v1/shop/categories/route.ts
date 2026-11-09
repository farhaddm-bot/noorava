import { ok, route } from "@/lib/http";
import { storefrontCategories } from "@/modules/shop/storefront.service";

export const GET = route(async (req) => {
  return ok(await storefrontCategories(), req);
});
