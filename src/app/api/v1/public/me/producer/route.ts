import { ok, route } from "@/lib/http";
import { authenticateApi } from "@/lib/auth/guards";
import { requirePermissionApi } from "@/lib/auth/guards";
import { producerPortalPayload } from "@/modules/shop/producers.service";

/** Producer portal — strictly scoped to the actor's PRODUCER role scope. */
export const GET = route(async (req) => {
  const actor = await authenticateApi("public");
  await requirePermissionApi(req, actor, "producer.own.view");
  return ok(await producerPortalPayload(actor), req);
});
