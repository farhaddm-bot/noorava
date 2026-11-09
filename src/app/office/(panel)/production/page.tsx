import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ProductionPanel } from "@/components/nec/production/production-panel";

export const metadata: Metadata = { title: "تولید" };

export default async function ProductionPage() {
  const actor = await requirePermissionPage("office", "/office/production", "production.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">تولید و کارگاه‌ها</h1>
        <p className="text-sm text-muted-foreground">
          دستور کارها، واگذاری تکالیف به تولیدگران، کنترل کیفیت و ثبت کالای ساخته‌شده.
        </p>
      </div>
      <ProductionPanel canManage={actor.permissions.has("production.manage")} />
    </div>
  );
}
