import { ok, route } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { sponsorPortalPayload } from "@/modules/donations/sponsors.service";

/** Corporate sponsor portal — strictly scoped to the account's sponsor ids. */
export const GET = route(async (req) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  return ok(await sponsorPortalPayload(actor), req);
});
