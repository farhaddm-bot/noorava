"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Loader2, HeartHandshake, RefreshCcw, Bell } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Payload {
  donor: { donorCode: string; isAnonymousPublic: boolean } | null;
  totals: { lifetimeToman: number; thisYearToman: number; donationCount: number; lastDonationAt: string | null; activeRecurringCount: number } | null;
  donations: Array<{ id: string; donationNo: string; type: string; status: string; isMonetary: boolean; amountToman: number; channel: string; isAnonymous: boolean; donatedAt: string; campaignTitle: string | null; caseTitle: string | null; receiptNo: string | null }>;
  receipts: Array<{ receiptNo: string; amountToman: number; issuedAt: string; donation: { donationNo: string; donatedAt: string } }>;
  supportedCampaigns: Array<{ id: string; titleFa: string; totalToman: number }>;
  supportedCases: Array<{ id: string; caseNo: string; title: string; totalToman: number }>;
}

const KINDS: Array<[string, string]> = [
  ["donation_success", "کمک موفق"], ["donation_failed", "پرداخت ناموفق"],
  ["recurring_charge_failed", "خطای کمک مستمر"], ["campaign_progress", "پیشرفت کمپین"],
  ["campaign_completed", "تکمیل کمپین"], ["case_funding_milestone", "تأمین کامل پرونده"],
  ["refund_update", "وضعیت بازگشت وجه"],
];
const CHANNELS: Array<[string, string]> = [["in_app", "درون‌برنامه‌ای"], ["sms", "پیامک"], ["email", "ایمیل"]];

export function DonorPortalPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState<Record<string, Record<string, boolean>> | null>(null);
  const [prefsSaved, setPrefsSaved] = useState(false);

  const load = useCallback(() => {
    apiFetch<Payload>("/api/v1/public/me/donations").then(setData).catch((e) => setError(e instanceof ApiClientError ? e.userMessage : "خطا"));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    apiFetch<{ current: Record<string, Record<string, boolean>> | null }>("/api/v1/public/me/notification-preferences")
      .then((r) => setPrefs(r.current))
      .catch(() => undefined);
  }, []);

  if (error) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          {error}
          <div className="mt-3"><Link href="/donate" className="text-primary hover:underline">اولین کمک خود را ثبت کنید →</Link></div>
        </CardContent>
      </Card>
    );
  }
  if (!data) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const savePrefs = async (kind: string, channel: string, value: boolean) => {
    const next = { ...(prefs ?? {}), [kind]: { ...(prefs?.[kind] ?? {}), [channel]: value } };
    setPrefs(next);
    await apiFetch("/api/v1/public/me/notification-preferences", { method: "PATCH", body: { prefs: { [kind]: { [channel]: value } } } }).catch(() => undefined);
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <KPI icon={<HeartHandshake className="h-4 w-4 text-primary" />} label="مجموع کمک‌ها" value={formatMoney(data.totals?.lifetimeToman ?? 0)} />
        <KPI icon={<HeartHandshake className="h-4 w-4 text-primary" />} label="امسال" value={formatMoney(data.totals?.thisYearToman ?? 0)} />
        <KPI icon={<RefreshCcw className="h-4 w-4 text-primary" />} label="طرح‌های مستمر فعال" value={toFaDigits(data.totals?.activeRecurringCount ?? 0)} />
        <KPI icon={<Bell className="h-4 w-4 text-primary" />} label="تعداد پرداخت" value={toFaDigits(data.totals?.donationCount ?? 0)} />
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">تاریخچه کمک‌های من</CardTitle></CardHeader>
        <CardContent className="space-y-1.5 text-xs">
          {data.donations.length === 0 && <p className="text-muted-foreground">هنوز کمکی ثبت نشده — <Link href="/donate" className="text-primary hover:underline">اولین کمک</Link></p>}
          {data.donations.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
              <span className="ltr-iso font-medium">{d.donationNo}</span>
              <Badge variant={d.status === "verified" ? "secondary" : d.status === "failed" || d.status === "cancelled" ? "destructive" : "outline"}>
                {d.status === "verified" ? "تأییدشده" : d.status === "pending" ? "در انتظار" : d.status === "failed" ? "ناموفق" : d.status === "refunded" ? "بازگشت‌شده" : d.status === "partially_refunded" ? "بازگشت جزئی" : "لغوشده"}
              </Badge>
              <span className="ltr-iso">{d.isMonetary ? formatMoney(d.amountToman) : "کالا"}</span>
              <span className="text-muted-foreground">{d.campaignTitle ?? d.caseTitle ?? "عمومی"}</span>
              <span className="text-muted-foreground">{formatJalali(d.donatedAt)}</span>
              {d.receiptNo && <span className="ltr-iso text-[10px] text-primary">رسید {d.receiptNo}</span>}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">کمپین‌ها و پرونده‌های حمایتی من</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {data.supportedCampaigns.length === 0 && data.supportedCases.length === 0 && <p className="text-muted-foreground">هنوز حمایتی هدف‌مند ندارید.</p>}
            {data.supportedCampaigns.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                <span>کمپین: {c.titleFa}</span>
                <span className="ltr-iso">{formatMoney(c.totalToman)}</span>
              </div>
            ))}
            {data.supportedCases.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                <span>پرونده: {c.title}</span>
                <span className="ltr-iso">{formatMoney(c.totalToman)}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">رسیدهای من</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {data.receipts.length === 0 && <p className="text-muted-foreground">رسیدی صادر نشده است.</p>}
            {data.receipts.map((r) => (
              <div key={r.receiptNo} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                <span className="ltr-iso font-medium">{r.receiptNo}</span>
                <span className="ltr-iso">{formatMoney(r.amountToman)}</span>
                <span className="text-muted-foreground">{formatJalali(r.issuedAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            ترجیحات اعلان
            {prefsSaved && <span className="text-xs text-emerald-600">ذخیره شد ✓</span>}
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto text-xs">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground">
                <th className="p-2 text-start">رویداد</th>
                {CHANNELS.map(([c, l]) => <th key={c} className="p-2 text-center">{l}</th>)}
              </tr>
            </thead>
            <tbody>
              {KINDS.map(([kind, label]) => (
                <tr key={kind} className="border-t">
                  <td className="p-2">{label}</td>
                  {CHANNELS.map(([ch]) => (
                    <td key={ch} className="p-2 text-center">
                      <Switch
                        checked={prefs?.[kind]?.[ch] ?? ["donation_success", "donation_failed", "recurring_charge_failed"].includes(kind) ? ch === "in_app" || ch === (kind === "donation_success" ? "email" : "sms") : ch === "in_app"}
                        onCheckedChange={(v) => savePrefs(kind, ch, v)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3 text-sm">
        <Link href="/account/recurring" className="text-primary hover:underline">مدیریت کمک‌های مستمر →</Link>
        {data.donor?.donorCode && <span className="text-muted-foreground">کد خیر شما: <span className="ltr-iso">{data.donor.donorCode}</span></span>}
      </div>
    </div>
  );
}

function KPI({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">{icon}{label}</div>
      <p className="mt-1 font-extrabold ltr-iso">{value}</p>
    </div>
  );
}
