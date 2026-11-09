import { ok, route } from "@/lib/http";
import { errors } from "@/lib/errors";
import { trackGuestOrder } from "@/modules/shop/orders.service";

/** Guest order tracking — requires BOTH orderNo and the order's phone. */
export const GET = route(async (req) => {
  const sp = new URL(req.url).searchParams;
  const orderNo = sp.get("orderNo");
  const phone = sp.get("phone");
  if (!orderNo || !phone) throw errors.validation("orderNo and phone are required");
  return ok(await trackGuestOrder(orderNo, phone), req);
});
