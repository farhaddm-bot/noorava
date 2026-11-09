import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { approvePayout, payPayout, cancelPayout } from "@/modules/shop/revenue.service";
import { payoutActionSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  const parsed = payoutActionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  if (parsed.data.action === "approve") {
    await requirePermissionApi(req, actor, "producer.payout.approve");
    const payout = await approvePayout(id, { userId: actor.userId }, requestMeta(req));
    return ok({ id: payout.id, status: payout.status }, req);
  }
  if (parsed.data.action === "pay") {
    await requirePermissionApi(req, actor, "producer.payout.approve");
    const payout = await payPayout(id, parsed.data.reference, { userId: actor.userId }, requestMeta(req));
    return ok({ id: payout.id, status: payout.status, paidAt: payout.paidAt }, req);
  }
  await requirePermissionApi(req, actor, "producer.payout.create");
  const payout = await cancelPayout(id, parsed.data.reason ?? "cancelled", { userId: actor.userId }, requestMeta(req));
  return ok({ id: payout.id, status: payout.status }, req);
});
