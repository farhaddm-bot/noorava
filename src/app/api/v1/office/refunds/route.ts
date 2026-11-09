import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { proposeRefund } from "@/modules/donations/donations.service";
import { refundProposeSchema, zodIssues } from "@/modules/donations/validators";

/** Refund queue (proposed/approved) — `donation.view`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.view");
  const sp = new URL(req.url).searchParams;
  const status = sp.get("status");
  const rows = await db.refund.findMany({
    where: status ? { status } : {},
    include: { donation: { select: { donationNo: true, amountToman: true, status: true } } },
    orderBy: { proposedAt: "desc" },
    take: 100,
  });
  // proposer/approver are logical refs — resolve names explicitly
  const userIds = [...new Set(rows.flatMap((r) => [r.proposedById, r.approvedById]).filter(Boolean))] as string[];
  const users = await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayNameFa: true } });
  const nameById = new Map(users.map((u) => [u.id, u.displayNameFa]));
  return ok(
    rows.map((r) => ({ ...r, proposerNameFa: nameById.get(r.proposedById) ?? null, approverNameFa: r.approvedById ? nameById.get(r.approvedById) ?? null : null })),
    req,
  );
});

/** Propose a refund — `donation.refund.propose` (SoD checked at approval). */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.refund.propose");
  const parsed = refundProposeSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const refund = await proposeRefund(
    parsed.data,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(refund, req, { status: 201 });
});
