import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { allocateDonation, listAllocations } from "@/modules/donations/allocations.service";
import { allocationCreateSchema, zodIssues } from "@/modules/donations/validators";

/** Allocation ledger — `donation.allocation.manage` (read) / write (same perm). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.allocation.manage");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listAllocations({ donationId: sp.get("donationId") ?? undefined, targetType: sp.get("targetType") ?? undefined, page, pageSize });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total, requestId: ctx.requestId } });
});

/** Allocate part/all of a verified donation — append-only row. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.allocation.manage");
  const parsed = allocationCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await allocateDonation(
    parsed.data,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(row, req, { status: 201 });
});
