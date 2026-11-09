import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { DonationReports } from "@/components/nec/donations/donation-reports";

export const metadata: Metadata = { title: "گزارش‌های کمک‌های مالی" };

export default async function DonationReportsPage() {
  await requirePermissionPage("office", "/office/reports/donations", "report.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">گزارش‌های کمک‌های مالی</h1>
        <p className="text-sm text-muted-foreground">
          بازه‌ای، کمپین، پرونده، حفظ خیرین، مستمر، حامیان سازمانی و مقید/آزاد — فقط کمک‌های تأییدشدهٔ پولی در محاسبات پولی.
        </p>
      </div>
      <DonationReports />
    </div>
  );
}
