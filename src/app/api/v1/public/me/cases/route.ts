import { ok, route } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { myCases } from "@/modules/beneficiaries/selfservice.service";

/** Own case statuses + timelines + assistance history (masked internal detail). */
export const GET = route(async (req) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  return ok(await myCases(actor.userId), req);
});
