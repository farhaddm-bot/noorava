import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { FinanceDashboardView } from "@/components/nec/finance/finance-dashboard";

export const metadata: Metadata = { title: "دفتر مالی" };

/** Financial dashboard (STAGE 5 §7) — `ledger.view`. */
export default async function FinancePage() {
  await requirePermissionPage("office", "/office/finance", "ledger.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">دفتر مالی و حسابداری</h1>
        <p className="text-sm text-muted-foreground">
          حسابداری دوبل با مرجع‌های قابل‌ردیابی — پرداخت‌ها، کمک‌ها، تخصیص‌ها، هزینه‌ها، پرداخت حمایتی، فروش، سهم تولیدکنندگان، برگشت‌ها و مغایرت‌گیری هر کدام موجودیت جدا هستند و هرگز با هم اشتباه نمی‌شوند.
        </p>
      </div>
      <FinanceDashboardView />
    </div>
  );
}
