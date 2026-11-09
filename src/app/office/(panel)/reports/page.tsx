import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { protectionReports } from "@/modules/cases/reports.service";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "گزارش‌های حمایت" };

const CAT_FA: Record<string, string> = {
  medical: "درمان", housing: "مسکن", education: "آموزش", livelihood: "امرار معاش",
  essential: "نیازهای ضروری", employment: "اشتغال", equipment: "تجهیزات",
  emergency: "اضطراری", other: "سایر",
};
const B_STATUS_FA: Record<string, string> = {
  registered: "ثبت‌شده", pending_verification: "در انتظار تأیید", under_assessment: "در حال ارزیابی",
  approved: "تأییدشده", active: "فعال", suspended: "تعلیق", closed: "بسته", rejected: "ردشده",
};

/** Protection reports — aggregates only (anonymized; no P2/P3 fields). */
export default async function ReportsPage() {
  await requirePermissionPage("office", "/office/reports", "report.view");
  const r = await protectionReports({ userId: "", roles: [{ code: "SUPER_ADMIN", scopeType: "global", scopeId: "" }] });
  const totalBeneficiaries = r.beneficiariesByStatus.reduce((a, b) => a + b.count, 0);
  const totalCases = r.casesByStatus.reduce((a, b) => a + b.count, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">گزارش‌های حمایت</h1>
        <p className="text-sm text-muted-foreground">
          آمار تجمعی و بی‌نام — هیچ اطلاعات شخصی‌ساز (P2/P3) در گزارش‌ها نمایش داده نمی‌شود.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="همراهان نور (همه)" value={toFaDigits(totalBeneficiaries)} />
        <Kpi label="خانوارها" value={toFaDigits(r.households.count)} hint={`میانگین اعضا: ${toFaDigits(r.households.avgMembers)}`} />
        <Kpi label="پرونده‌های فعال" value={toFaDigits(r.activeCases)} />
        <Kpi label="میانگین زمان رسیدگی" value={r.avgProcessingDays != null ? `${toFaDigits(r.avgProcessingDays)} روز` : "—"} hint={`${toFaDigits(totalCases)} پرونده کل`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">همراهان نور بر اساس وضعیت</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            {r.beneficiariesByStatus.length === 0 && <p className="text-sm text-muted-foreground">داده‌ای نیست.</p>}
            {r.beneficiariesByStatus.map((g) => (
              <div key={g.status} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <StatusBadge family="beneficiary" value={g.status} label={B_STATUS_FA[g.status] ?? g.status} />
                <span className="font-bold ltr-iso">{toFaDigits(g.count)}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">پرونده‌ها بر اساس وضعیت</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            {r.casesByStatus.length === 0 && <p className="text-sm text-muted-foreground">داده‌ای نیست.</p>}
            {r.casesByStatus.map((g) => (
              <div key={g.status} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <StatusBadge family="case" value={g.status} label={g.statusFa} />
                <span className="font-bold ltr-iso">{toFaDigits(g.count)}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">پرونده‌ها و حمایت بر اساس دسته</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 text-start font-medium">دسته</th>
                  <th className="py-2 text-start font-medium">تعداد</th>
                  <th className="py-2 text-start font-medium">مصوب</th>
                  <th className="py-2 text-start font-medium">پرداخت‌شده</th>
                </tr>
              </thead>
              <tbody>
                {r.casesByCategory.length === 0 && (
                  <tr><td colSpan={4} className="py-6 text-center text-muted-foreground">داده‌ای نیست.</td></tr>
                )}
                {r.casesByCategory.map((g) => (
                  <tr key={g.categoryCode} className="border-b last:border-0">
                    <td className="py-2">{CAT_FA[g.categoryCode] ?? g.categoryCode}</td>
                    <td className="py-2 ltr-iso">{toFaDigits(g.count)}</td>
                    <td className="py-2 text-xs ltr-iso">{g.approvedToman ? formatMoney(g.approvedToman) : "—"}</td>
                    <td className="py-2 text-xs ltr-iso">{g.paidToman ? formatMoney(g.paidToman) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">بار کاری مددکاران</CardTitle>
            <CardDescription>تعداد پرونده‌های باز منتسب‌شده — اسامی کارکنان (نه مددجویان) نمایش داده می‌شود.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {r.workload.length === 0 && <p className="text-sm text-muted-foreground">انتسابی وجود ندارد.</p>}
            {r.workload.map((w) => (
              <div key={w.workerId} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <span>{w.nameFa}</span>
                <span className="font-bold ltr-iso">{toFaDigits(w.total)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">هشدارها</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          <p>
            پیگیری‌های معوق (سرسوت گذشته و باز):{" "}
            <span className="font-bold text-state-danger ltr-iso">{toFaDigits(r.overdueFollowUps)}</span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-[12px] text-muted-foreground">{label}</p>
        <p className="mt-1 text-xl font-extrabold ltr-iso">{value}</p>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
