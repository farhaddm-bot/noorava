"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

type Kind = "period" | "campaign" | "case" | "retention" | "recurring" | "corporate" | "restriction";

const KINDS: Array<[Kind, string]> = [
  ["period", "بازه‌ای"], ["campaign", "کمپین"], ["case", "پرونده"], ["retention", "حفظ خیرین"],
  ["recurring", "کمک مستمر"], ["corporate", "حامیان سازمانی"], ["restriction", "مقید/آزاد"],
];

export function DonationReports() {
  const [kind, setKind] = useState<Kind>("period");
  const [payload, setPayload] = useState<{ kind: Kind; data: unknown } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/office/reports/donations?kind=${kind}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled) setPayload({ kind, data: j?.data ?? { error: true } });
      })
      .catch(() => {
        if (!cancelled) setPayload({ kind, data: { error: true } });
      });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const data = payload && payload.kind === kind ? payload.data : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${kind === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{KINDS.find(([k]) => k === kind)?.[1]}</CardTitle></CardHeader>
        <CardContent className="text-[13px]">
          {data === null ? (
            <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : (
            <ReportBody kind={kind} data={data} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ReportBody({ kind, data }: { kind: Kind; data: unknown }) {
  if (!data || (data as { error?: boolean }).error) return <p className="py-6 text-center text-muted-foreground">داده‌ای موجود نیست.</p>;
  const d = data as Record<string, unknown>;

  if (kind === "period") {
    const rows = d as unknown as Array<{ bucket: string; totalToman: number; count: number }>;
    const max = Math.max(1, ...rows.map((r) => r.totalToman));
    return (
      <div className="space-y-2">
        {rows.length === 0 && <p className="text-muted-foreground">داده‌ای نیست.</p>}
        {rows.map((r) => (
          <div key={r.bucket} className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-xs text-muted-foreground ltr-iso">{r.bucket}</span>
            <div className="h-4 flex-1 overflow-hidden rounded bg-muted">
              <div className="h-full bg-primary/70" style={{ width: `${Math.round((r.totalToman / max) * 100)}%` }} />
            </div>
            <span className="w-44 text-end ltr-iso">{formatMoney(r.totalToman)}</span>
            <span className="w-16 text-end text-xs text-muted-foreground">{toFaDigits(r.count)} پرداخت</span>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "campaign") {
    const rows = d as unknown as Array<{ campaignNo: string; titleFa: string; status: string; goalAmountToman: number; collectedToman: number; donationCount: number }>;
    return (
      <Table head={["کمپین", "وضعیت", "هدف", "جمع‌آوری", "پرداخت‌ها"]} rows={rows.map((r) => [r.titleFa, r.status, formatMoney(r.goalAmountToman), formatMoney(r.collectedToman), toFaDigits(r.donationCount)])} />
    );
  }

  if (kind === "case") {
    const rows = d as unknown as Array<{ caseNo: string; title: string; beneficiaryName: string; allocatedToman: number; allocationCount: number }>;
    return (
      <Table head={["پرونده", "عنوان", "همراه نور", "تخصیص‌یافته", "تخصیص‌ها"]} rows={rows.map((r) => [r.caseNo, r.title, r.beneficiaryName, formatMoney(r.allocatedToman), toFaDigits(r.allocationCount)])} />
    );
  }

  if (kind === "retention") {
    const r = d as unknown as { thisYearDonors: number; lastYearDonors: number; retainedDonors: number; retentionPercent: number | null };
    return (
      <div className="grid gap-3 sm:grid-cols-4">
        <KPI label="خیرین امسال" value={toFaDigits(r.thisYearDonors)} />
        <KPI label="خیرین پارسال" value={toFaDigits(r.lastYearDonors)} />
        <KPI label="حفظ‌شده (تکرار)" value={toFaDigits(r.retainedDonors)} />
        <KPI label="نرخ حفظ" value={r.retentionPercent != null ? `${toFaDigits(r.retentionPercent)}٪` : "—"} />
      </div>
    );
  }

  if (kind === "recurring") {
    const r = d as unknown as { plans: Record<string, number>; monthlyRecurringToman: number; monthlyRecurringCount: number; byFrequency: Array<{ frequency: string; count: number; monthlyToman: number }> };
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <KPI label="فعال" value={toFaDigits(r.plans.active)} />
          <KPI label="متوقف" value={toFaDigits(r.plans.paused)} />
          <KPI label="لغوشده" value={toFaDigits(r.plans.cancelled)} />
          <KPI label="درآمد ماهانهٔ مستمر" value={formatMoney(r.monthlyRecurringToman)} />
        </div>
        <Table head={["دوره", "تعداد طرح", "جمع ماهانه"]} rows={r.byFrequency.map((f) => [f.frequency, toFaDigits(f.count), formatMoney(f.monthlyToman)])} />
      </div>
    );
  }

  if (kind === "corporate") {
    const rows = d as unknown as Array<{ sponsorCode: string; nameFa: string; status: string; donatedToman: number; donationCount: number; committedToman: number; contractCount: number }>;
    return (
      <Table head={["سازمان", "وضعیت", "کمک تأییدشده", "پرداخت‌ها", "تعهد", "قراردادها"]} rows={rows.map((r) => [r.nameFa, r.status, formatMoney(r.donatedToman), toFaDigits(r.donationCount), formatMoney(r.committedToman), toFaDigits(r.contractCount)])} />
    );
  }

  // restriction
  const r = d as unknown as { monetary: Array<{ restriction: string; totalToman: number; count: number }>; inKind: { estimatedValueToman: number; count: number } };
  const FA: Record<string, string> = { unrestricted: "آزاد", case: "مقید به پرونده", campaign: "مقید به کمپین", program: "مقید به برنامه" };
  return (
    <div className="space-y-3">
      <Table head={["نوع مقیدیت", "جمع", "تعداد"]} rows={r.monetary.map((m) => [FA[m.restriction] ?? m.restriction, formatMoney(m.totalToman), toFaDigits(m.count)])} />
      <p className="text-xs text-muted-foreground">کمک‌های غیرنقدی: {toFaDigits(r.inKind.count)} مورد با ارزش تقریبی {formatMoney(r.inKind.estimatedValueToman)} (در گزارش‌های پولی محاسبه نمی‌شود).</p>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  if (rows.length === 0) return <p className="py-6 text-center text-muted-foreground">داده‌ای نیست.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b bg-muted/50 text-muted-foreground">
            {head.map((h) => <th key={h} className="p-2.5 text-start font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b">
              {r.map((c, j) => <td key={j} className="p-2.5">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KPI({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-lg font-extrabold">{value}</p>
    </div>
  );
}
