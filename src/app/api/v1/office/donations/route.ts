import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listDonations, recordOfficeDonation } from "@/modules/donations/donations.service";
import { officeDonationSchema, zodIssues } from "@/modules/donations/validators";

/** Donation list + verified-sum aggregates — `donation.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listDonations({
    q: sp.get("q") ?? undefined,
    status: sp.get("status") ?? undefined,
    type: sp.get("type") ?? undefined,
    channel: sp.get("channel") ?? undefined,
    campaignId: sp.get("campaignId") ?? undefined,
    caseId: sp.get("caseId") ?? undefined,
    sponsorId: sp.get("sponsorId") ?? undefined,
    donorProfileId: sp.get("donorProfileId") ?? undefined,
    dateFrom: sp.get("from") ? new Date(sp.get("from")!) : undefined,
    dateTo: sp.get("to") ? new Date(sp.get("to")!) : undefined,
    page,
    pageSize,
  });
  return ok(result.rows, req, {
    meta: { page, pageSize, total: result.total, verifiedSumToman: result.verifiedSumToman, verifiedCount: result.verifiedCount, requestId: ctx.requestId },
  });
});

/** Record an office donation (bank transfer / POS / cash / in-kind) — `donation.create`. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.create");
  const parsed = officeDonationSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await recordOfficeDonation(
    parsed.data,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok({ donationNo: result.donation.donationNo, donationId: result.donation.id, receiptNo: result.receipt.receiptNo }, req, { status: 201 });
});
