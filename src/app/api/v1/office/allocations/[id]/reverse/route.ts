import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { reverseAllocation } from "@/modules/donations/allocations.service";
import { allocationReverseSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

/** Reverse (full/partial) an allocation — append-only negative row. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.allocation.manage");
  const parsed = allocationReverseSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await reverseAllocation(
    id,
    parsed.data.amountToman,
    parsed.data.reason,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(row, req, { status: 201 });
});
