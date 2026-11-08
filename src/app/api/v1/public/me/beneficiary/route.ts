import { ok, route } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { myBeneficiaryProfile } from "@/modules/beneficiaries/selfservice.service";

/** Own همراه نور profile (self sees own data; no office fields leak). */
export const GET = route(async (req) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  return ok(await myBeneficiaryProfile(actor.userId), req);
});
