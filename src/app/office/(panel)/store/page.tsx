import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { StoreDashboard } from "@/components/nec/shop/store-dashboard";

export const metadata: Metadata = { title: "پیشخوان فروشگاه" };

export default async function StorePage() {
  await requirePermissionPage("office", "/office/store", "store.dashboard.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پیشخوان فروشگاه</h1>
        <p className="text-sm text-muted-foreground">شاخص‌های زندهٔ فروش، انبار، تولید و تسویه تولیدگران.</p>
      </div>
      <StoreDashboard />
    </div>
  );
}
