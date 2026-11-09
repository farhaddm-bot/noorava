import { ok, route } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { globalOfficeSearch } from "@/modules/identity/search.service";
import { searchQuery } from "@/modules/identity/validators";

/** Global search — results strictly filtered by the actor's permissions. */
export const GET = route(async (req) => {
  const actor = await getActor("office");
  if (!actor) throw errors.unauthenticated();
  const parsed = searchQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) throw errors.validation("Invalid query");
  const hits = await globalOfficeSearch(actor, parsed.data.q);
  return ok({ hits }, req);
});
