import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { transitionEntitlement } from "@/modules/shop/revenue.service";
import { entitlementTransitionSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "producer.entitlement.approve");
  const parsed = entitlementTransitionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const ent = await transitionEntitlement(id, parsed.data.to, parsed.data.note, { userId: actor.userId }, requestMeta(req));
  return ok({ id: ent.id, status: ent.status }, req);
});
