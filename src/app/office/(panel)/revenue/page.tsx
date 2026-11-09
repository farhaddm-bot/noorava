import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { RevenuePanel } from "@/components/nec/shop/revenue-panel";

export const metadata: Metadata = { title: "سهیم‌سازی درآمد تولیدگران" };

export default async function RevenuePage() {
  const actor = await requirePermissionPage("office", "/office/revenue", "revenue_policy.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">سهیم‌سازی درآمد تولیدگران</h1>
        <p className="text-sm text-muted-foreground">
          سیاست‌های نسخه‌دار سهم تولیدگر و دفتر کل غیرقابل تغییر درآمدها.
        </p>
      </div>
      <RevenuePanel
        perms={{ policyManage: actor.permissions.has("revenue_policy.manage"), entitlementApprove: actor.permissions.has("producer.entitlement.approve"), payoutCreate: actor.permissions.has("producer.payout.create"), payoutApprove: actor.permissions.has("producer.payout.approve") }}
      />
    </div>
  );
}
