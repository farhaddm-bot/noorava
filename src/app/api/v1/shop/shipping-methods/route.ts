import { ok, route } from "@/lib/http";
import { listShippingMethods } from "@/modules/shop/shipping.service";

export const GET = route(async (req) => {
  return ok(await listShippingMethods(true), req);
});
