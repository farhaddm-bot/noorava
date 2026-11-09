import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { updateOwnPlan, transitionOwnPlan, getPlanCharges } from "@/modules/donations/recurring.service";
import { planUpdateSchema, planActionSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

/** Own-plan detail with full charge history. */
export const GET = route(async (req, ctx: Ctx) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const { id } = (await ctx.params) as { id: string };
  return ok(await getPlanCharges(id, { userId: actor.userId }), req);
});

/** Update amount/end date of an own plan. */
export const PATCH = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const { id } = (await ctx.params) as { id: string };
  const parsed = planUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const updated = await updateOwnPlan(
    id,
    { userId: actor.userId },
    parsed.data,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(updated, req);
});

/** pause | resume | cancel an own plan. */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const { id } = (await ctx.params) as { id: string };
  const parsed = planActionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const { action, reason } = parsed.data;
  const updated = await transitionOwnPlan(
    id,
    action,
    { userId: actor.userId },
    reason,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(updated, req);
});
