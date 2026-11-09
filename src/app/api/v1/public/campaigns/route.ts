import { ok, route } from "@/lib/http";
import { listPublicCampaigns, campaignSupporters } from "@/modules/donations/campaigns.service";

/** Public active campaigns with live progress (allocation-truth figures). */
export const GET = route(async (req) => {
  const campaigns = await listPublicCampaigns();
  const sp = new URL(req.url).searchParams;
  const supportersFor = sp.get("supporters");
  const supporters = supportersFor ? await campaignSupporters(supportersFor) : undefined;
  return ok({ campaigns, supporters }, req);
});
