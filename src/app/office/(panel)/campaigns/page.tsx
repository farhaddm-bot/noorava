import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CampaignsTable } from "@/components/nec/donations/campaigns-table";

export const metadata: Metadata = { title: "کمپین‌ها" };

export default async function CampaignsPage() {
  const actor = await requirePermissionPage("office", "/office/campaigns", "campaign.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">کمپین‌های جمع‌آوری</h1>
        <p className="text-sm text-muted-foreground">
          پیش‌نویس → تأیید (شخصِ غیر از مالک) → انتشار/زمان‌بندی → توقف/پایان — مبلغ جمع‌آوری از دفتر تخصیص خوانده می‌شود.
        </p>
      </div>
      <CampaignsTable canCreate={actor.permissions.has("campaign.create")} />
    </div>
  );
}
