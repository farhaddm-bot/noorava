import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CampaignDetailPanel } from "@/components/nec/donations/campaign-detail-panel";

export const metadata: Metadata = { title: "جزئیات کمپین" };

export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/campaigns/${id}`, "campaign.view");
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-extrabold">جزئیات کمپین</h1>
      <CampaignDetailPanel
        campaignId={id}
        perms={{ update: actor.permissions.has("campaign.update"), publish: actor.permissions.has("campaign.publish"), close: actor.permissions.has("campaign.close") }}
      />
    </div>
  );
}
