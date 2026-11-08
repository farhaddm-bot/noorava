import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { getDonationDetail } from "@/modules/donations/donations.service";
import { allocationHistory } from "@/modules/donations/allocations.service";

type Ctx = { params: { id: string } };

/** Donation detail: transactions, allocations, refunds, receipt — `donation.view`. */
export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "donation.view");
  const detail = await getDonationDetail(id);
  const history = await allocationHistory(id);
  return ok({ ...detail, allocationHistory: history }, req);
});
