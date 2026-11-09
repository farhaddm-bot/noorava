import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { FinanceReportsView } from "@/components/nec/finance/finance-reports";

export const metadata: Metadata = { title: "گزارش‌های مالی" };

/** Financial reports (STAGE 5 §11). */
export default async function FinanceReportsPage() {
  await requirePermissionPage("office", "/office/finance/reports", "finance.report.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">گزارش‌های مالی</h1>
        <p className="text-sm text-muted-foreground">صورت درآمد و هزینه، ترازنامه، گردش وجوه نقد، گزارش کمک/کمپین/هزینه/پرداخت حمایتی/تسویه، مغایرت‌گیری بانک، دفتر کل و مقایسهٔ دوره‌ها — با فیلتر تاریخ و خروجی CSV.</p>
      </div>
      <FinanceReportsView />
    </div>
  );
}
