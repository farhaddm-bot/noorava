import { ok, route } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import type { Portal } from "@/lib/auth/session";

/** Identity + roles + effective permissions snapshot for the current session. */
export const GET = route(async (req) => {
  const portal: Portal = new URL(req.url).searchParams.get("portal") === "office" ? "office" : "public";
  const actor = await getActor(portal);
  if (!actor) throw errors.unauthenticated();
  return ok(
    {
      userId: actor.userId,
      displayNameFa: actor.displayNameFa,
      email: actor.email,
      phone: actor.phone,
      portal: actor.portal,
      roles: actor.roles,
      permissions: [...actor.permissions].sort(),
      staff: actor.staff,
    },
    req,
  );
});
