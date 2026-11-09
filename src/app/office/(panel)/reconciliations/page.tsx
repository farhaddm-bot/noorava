import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ReconciliationsPanel } from "@/components/nec/donations/reconciliations-panel";

export const metadata: Metadata = { title: "مغایرت‌گیری درگاه" };

export default async function ReconciliationsPage() {
  await requirePermissionPage("office", "/office/reconciliations", "finance.reconciliation.run");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">مغایرت‌گیری درگاه پرداخت</h1>
        <p className="text-sm text-muted-foreground">
          مقایسهٔ تراکنش‌های درگاه با وضعیت کمک‌ها، شناسایی مغایرت‌ها و بستن دوره.
        </p>
      </div>
      <ReconciliationsPanel />
    </div>
  );
}
