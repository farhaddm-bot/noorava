import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { officeTransitionPlan } from "@/modules/donations/recurring.service";
import { planActionSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

/** Office-side plan control. Actions: pause|resume|cancel (`recurring.manage`)
 *  · sandbox-fail-next (`payment.gateway.manage`, documented test hook). */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const body = (await readJson(req)) as { action?: string; reason?: string };
  const { id } = (await ctx.params) as { id: string };
  const meta = { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" };
  if (body.action === "sandbox-fail-next") {
    await requirePermissionApi(req, actor, "payment.gateway.manage");
    const { db } = await import("@/lib/db");
    const plan = await db.recurringDonationPlan.findUnique({ where: { id } });
    if (!plan) throw errors.notFound("Plan not found");
    const updated = await db.recurringDonationPlan.update({ where: { id: plan.id }, data: { sandboxNextOutcome: "failure" } });
    return ok({ sandboxNextOutcome: updated.sandboxNextOutcome }, req);
  }
  await requirePermissionApi(req, actor, "recurring.manage");
  const parsed = planActionSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(await officeTransitionPlan(id, parsed.data.action, { userId: actor.userId }, parsed.data.reason, meta), req);
});
