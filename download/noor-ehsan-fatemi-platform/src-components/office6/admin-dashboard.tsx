"use client";

/**
 * Administration dashboard (STAGE 6 §10) — organization-wide KPIs with
 * permission-filtered, user-configurable widgets (D-034).
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { toFaDigits } from "@/lib/jalali";

interface Widget { key: string; labelFa: string; permission: string; span: number }
interface KpiUsers { total: number; active: number; staff: number; pendingInvitations: number; lockedSessions: number }
interface KpiCases { total: number; open: number; approvedFundingToman: number; paidToman: number }
interface KpiDonations { verifiedCount: number; verifiedToman: number; monthToman: number; campaignsActive: number }
interface KpiFinance { incomeToman: number; expenseToman: number; bankToman: number; pendingApprovals: number }
interface KpiOrders { total: number; pending: number; monthRevenueToman: number; openReturns: number }
interface KpiTasks { open: number; overdue: number; mine: number }
interface KpiCalendar { today: number; week: number; beneficiaryVisits: number }
interface KpiContent { published: number; drafts: number; scheduled: number; pendingTestimonials: number }
interface KpiCommunication { messages30d: number; failed: number; scheduled: number; templates: number }
interface KpiAudit { events24h: number; denials24h: number; failedLogins24h: number; lockouts: number }
interface KpiOrg { departments: number; teams: number; locations: number; positions: number; activePolicies: number }
interface KpiStore { productsPublished: number; lowStock: number; producerPayableToman: number }
interface Kpis {
  users?: KpiUsers; cases?: KpiCases; donations?: KpiDonations; finance?: KpiFinance;
  orders?: KpiOrders; tasks?: KpiTasks; calendar?: KpiCalendar; content?: KpiContent;
  communication?: KpiCommunication; audit?: KpiAudit; org?: KpiOrg; store?: KpiStore;
}
interface Payload { widgets: { available: Widget[]; selected: string[] }; kpis: Kpis }

function KpiRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span className="font-extrabold ltr-iso">{value}</span>
    </div>
  );
}

export function AdminDashboardView() {
  const [data, setData] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(() => {
    apiFetch<Payload>("/api/v1/office/admin/dashboard").then((d) => setData(d ?? null)).catch(() => setData(null));
  }, []);
  useEffect(load, [load]);

  const toggle = async (key: string) => {
    if (!data) return;
    const selected = data.widgets.selected.includes(key)
      ? data.widgets.selected.filter((k) => k !== key)
      : [...data.widgets.selected, key];
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/admin/widgets", { method: "PUT", body: { widgets: selected } });
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally { setBusy(false); }
  };

  if (!data) return <Loader2 className="h-5 w-5 animate-spin" />;
  const k = data.kpis;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle className="text-sm">ابزارک‌های داشبورد (بر اساس مجوز شما)</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {data.widgets.available.map((w) => (
            <button key={w.key} disabled={busy} onClick={() => toggle(w.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${data.widgets.selected.includes(w.key) ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}>
              {w.labelFa}
            </button>
          ))}
        </CardContent>
      </Card>
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data.widgets.selected.includes("users") && k.users && (
          <Card><CardHeader><CardTitle className="text-sm">کاربران و کارکنان</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="کل کاربران" value={toFaDigits(k.users.total)} />
              <KpiRow label="فعال" value={toFaDigits(k.users.active)} />
              <KpiRow label="کارکنان فعال" value={toFaDigits(k.users.staff)} />
              <KpiRow label="دعوت‌نامه‌های در انتظار" value={toFaDigits(k.users.pendingInvitations)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("cases") && k.cases && (
          <Card><CardHeader><CardTitle className="text-sm">پرونده‌های حمایتی</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="کل پرونده‌ها" value={toFaDigits(k.cases.total)} />
              <KpiRow label="در جریان" value={toFaDigits(k.cases.open)} />
              <KpiRow label="مبالغ تأییدشده" value={formatMoney(k.cases.approvedFundingToman)} />
              <KpiRow label="پرداخت‌شده" value={formatMoney(k.cases.paidToman)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("donations") && k.donations && (
          <Card><CardHeader><CardTitle className="text-sm">کمک‌های مالی</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="کمک‌های تأییدشده" value={toFaDigits(k.donations.verifiedCount)} />
              <KpiRow label="مجموع تأییدشده" value={formatMoney(k.donations.verifiedToman)} />
              <KpiRow label="این ماه" value={formatMoney(k.donations.monthToman)} />
              <KpiRow label="کمپین‌های فعال" value={toFaDigits(k.donations.campaignsActive)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("finance") && k.finance && (
          <Card><CardHeader><CardTitle className="text-sm">مالی و حسابداری</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="درآمد (دفتر)" value={formatMoney(k.finance.incomeToman)} />
              <KpiRow label="هزینه (دفتر)" value={formatMoney(k.finance.expenseToman)} />
              <KpiRow label="مانده بانک" value={formatMoney(k.finance.bankToman)} />
              <KpiRow label="در انتظار تأیید" value={toFaDigits(k.finance.pendingApprovals)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("orders") && k.orders && (
          <Card><CardHeader><CardTitle className="text-sm">فروشگاه و سفارش‌ها</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="کل سفارش‌ها" value={toFaDigits(k.orders.total)} />
              <KpiRow label="در حال پردازش" value={toFaDigits(k.orders.pending)} />
              <KpiRow label="فروش این ماه" value={formatMoney(k.orders.monthRevenueToman)} />
              <KpiRow label="مرجوعی باز" value={toFaDigits(k.orders.openReturns)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("tasks") && k.tasks && (
          <Card><CardHeader><CardTitle className="text-sm">وظایف جاری</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="باز" value={toFaDigits(k.tasks.open)} />
              <KpiRow label="معوق" value={toFaDigits(k.tasks.overdue)} />
              <KpiRow label="وظایف من" value={toFaDigits(k.tasks.mine)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("calendar") && k.calendar && (
          <Card><CardHeader><CardTitle className="text-sm">تقویم</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="امروز" value={toFaDigits(k.calendar.today)} />
              <KpiRow label="این هفته" value={toFaDigits(k.calendar.week)} />
              <KpiRow label="بازدید همراهان نور" value={toFaDigits(k.calendar.beneficiaryVisits)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("content") && k.content && (
          <Card><CardHeader><CardTitle className="text-sm">محتوای عمومی</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="منتشرشده" value={toFaDigits(k.content.published)} />
              <KpiRow label="پیش‌نویس/بررسی" value={toFaDigits(k.content.drafts)} />
              <KpiRow label="زمان‌بندی‌شده" value={toFaDigits(k.content.scheduled)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("communication") && k.communication && (
          <Card><CardHeader><CardTitle className="text-sm">ارتباطات</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="پیام‌های ۳۰ روز" value={toFaDigits(k.communication.messages30d)} />
              <KpiRow label="ناموفق" value={toFaDigits(k.communication.failed)} />
              <KpiRow label="زمان‌بندی‌شده" value={toFaDigits(k.communication.scheduled)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("audit") && k.audit && (
          <Card><CardHeader><CardTitle className="text-sm">امنیت و حسابرسی (۲۴ ساعت)</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="رویدادها" value={toFaDigits(k.audit.events24h)} />
              <KpiRow label="دسترسی غیرمجاز" value={toFaDigits(k.audit.denials24h)} />
              <KpiRow label="ورود ناموفق" value={toFaDigits(k.audit.failedLogins24h)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("org") && k.org && (
          <Card><CardHeader><CardTitle className="text-sm">ساختار سازمان</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="واحدها" value={toFaDigits(k.org.departments)} />
              <KpiRow label="تیم‌ها" value={toFaDigits(k.org.teams)} />
              <KpiRow label="نقاط حضور" value={toFaDigits(k.org.locations)} />
              <KpiRow label="مقررات فعال" value={toFaDigits(k.org.activePolicies)} />
            </CardContent></Card>
        )}
        {data.widgets.selected.includes("store") && k.store && (
          <Card><CardHeader><CardTitle className="text-sm">پیشخوان فروشگاه</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <KpiRow label="محصولات منتشرشده" value={toFaDigits(k.store.productsPublished)} />
              <KpiRow label="موجودی کم" value={toFaDigits(k.store.lowStock)} />
              <KpiRow label="بدهی تولیدکنندگان" value={formatMoney(k.store.producerPayableToman)} />
            </CardContent></Card>
        )}
      </div>
    </div>
  );
}
