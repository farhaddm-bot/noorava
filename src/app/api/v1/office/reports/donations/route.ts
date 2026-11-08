import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import {
  donationsByPeriod,
  donationsByCampaign,
  donationsByCase,
  donorRetention,
  recurringStats,
  corporateContributions,
  restrictedVsUnrestricted,
} from "@/modules/donations/reports.service";

/**
 * Donation & fundraising reports — `report.view` + `donation.view`.
 * kind= period | campaign | case | retention | recurring | corporate | restriction
 */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "report.view");
  await requirePermissionApi(req, actor, "donation.view");
  const sp = new URL(req.url).searchParams;
  const kind = sp.get("kind") ?? "period";
  const from = sp.get("from") ? new Date(sp.get("from")!) : undefined;
  const to = sp.get("to") ? new Date(sp.get("to")!) : undefined;
  switch (kind) {
    case "period":
      return ok(await donationsByPeriod(from ?? new Date(Date.now() - 365 * 86_400_000), to ?? new Date()), req);
    case "campaign":
      return ok(await donationsByCampaign(from, to), req);
    case "case":
      return ok(await donationsByCase(from, to), req);
    case "retention":
      return ok(await donorRetention(), req);
    case "recurring":
      return ok(await recurringStats(), req);
    case "corporate":
      return ok(await corporateContributions(), req);
    case "restriction":
      return ok(await restrictedVsUnrestricted(from, to), req);
    default:
      return ok({ error: "unknown kind" }, req, { status: 400 });
  }
});
