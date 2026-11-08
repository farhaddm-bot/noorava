import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { createPlan, listOwnPlans } from "@/modules/donations/recurring.service";
import { planCreateSchema, zodIssues } from "@/modules/donations/validators";

/** List own recurring plans + recent charges. */
export const GET = route(async (req) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  return ok(await listOwnPlans(actor.userId), req);
});

/** Create a recurring plan (provider-side mandate; no card data stored). */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const parsed = planCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const user = await db.user.findUnique({ where: { id: actor.userId }, select: { personId: true } });
  const plan = await createPlan(
    parsed.data,
    { userId: actor.userId, personId: user?.personId ?? null },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(plan, req, { status: 201 });
});
