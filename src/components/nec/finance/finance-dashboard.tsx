"use client";

/**
 * Financial dashboard (STAGE 5 §7) — accounting balances vs available cash vs
 * restricted funds, pending approvals, unreconciled lines, posting sync.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCcw, ShieldCheck, ShieldAlert } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { toFaDigits } from "@/lib/jalali";

interface Dashboard {
  totals: { totalIncomeToman: number; totalExpenseToman: number; netToman: number };
  donations: { verifiedToman: number; verifiedCount: number; inKindCount: number };
  campaignFundingToman: number;
  caseDisbursedToman: number;
  storeRevenueToman: number;
  producer: { liabilityToman: number; payablePayoutsToman: number };
  banks: Array<{ id: string; labelFa: string; bankName: string; bookBalanceToman: number }>;
  cashAvailableToman: number;
  restrictedToman: number;
  approvals: { pendingTxns: number; pendingDisbursements: number };
  reconciliation: { unmatched: number; matched: number; ignored: number };
  unpostedEvents: number;
  ledgerIntegrity: { debitToman: number; creditToman: number; balanced: boolean };
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={`mt-1 font-extrabold ltr-iso ${tone === "bad" ? "text-red-700" : tone === "warn" ? "text-amber-700" : tone === "good" ? "text-emerald-700" : ""}`}>{value}</p>
    </div>
  );
}

export function FinanceDashboardView() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/v1/office/finance/dashboard", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setData(j?.data ?? null))
      .catch(() => setData(null));
  }, []);
  useEffect(load, [load]);

  const runSync = async () => {
    setBusy(true); setMsg("");
    try {
      const j = await apiFetch("/api/v1/office/finance/sync", { method: "POST", body: {} });
      const d = j?.data;
      setMsg(`همگام‌سازی انجام شد — درآمد: ${d?.donationIncome ?? 0} · فروش: ${d?.orderRevenue ?? 0} · انباشت تولیدگر: ${d?.producerAccrual ?? 0} · تسویه: ${d?.producerPayout ?? 0} · برگشت: ${d?.donationRefund ?? 0}`);
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally { setBusy(false); }
  };

  if (!data) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2">
              درستی دفتر کل
              {data.ledgerIntegrity.balanced ? (
                <Badge className="bg-emerald-100 text-emerald-800"><ShieldCheck className="h-3 w-3" /> متوازن</Badge>
              ) : (
                <Badge variant="destructive"><ShieldAlert className="h-3 w-3" /> نامتوازن</Badge>
              )}
            </span>
            <Button size="sm" variant="outline" disabled={busy} onClick={runSync}>
              {busy ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <RefreshCcw className="me-1 h-4 w-4" />}
              همگام‌سازی ثبت‌های دفتر
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-[13px]">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Kpi label="درآمد کل (دفتری)" value={formatMoney(data.totals.totalIncomeToman)} tone="good" />
            <Kpi label="هزینهٔ کل (دفتری)" value={formatMoney(data.totals.totalExpenseToman)} />
            <Kpi label="خالص دوره" value={formatMoney(data.totals.netToman)} />
            <Kpi label="نقد در دسترس (بانک)" value={formatMoney(data.cashAvailableToman)} tone="good" />
            <Kpi label="وجوه مقیدشده" value={formatMoney(data.restrictedToman)} tone="warn" />
            <Kpi label="کمک‌های تأییدشده" value={formatMoney(data.donations.verifiedToman)} />
            <Kpi label="تأمین کمپین‌ها" value={formatMoney(data.campaignFundingToman)} />
            <Kpi label="پرداخت‌های حمایتی" value={formatMoney(data.caseDisbursedToman)} />
            <Kpi label="درآمد فروشگاه" value={formatMoney(data.storeRevenueToman)} />
            <Kpi label="بدهی تولیدکنندگان" value={formatMoney(data.producer.liabilityToman)} tone="warn" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Kpi label="در انتظار تأیید (تراکنش)" value={toFaDigits(data.approvals.pendingTxns)} tone={data.approvals.pendingTxns ? "warn" : undefined} />
            <Kpi label="در انتظار تأیید (پرداخت)" value={toFaDigits(data.approvals.pendingDisbursements)} tone={data.approvals.pendingDisbursements ? "warn" : undefined} />
            <Kpi label="سطرهای مغایرت‌نشده" value={toFaDigits(data.reconciliation.unmatched)} tone={data.reconciliation.unmatched ? "warn" : "good"} />
            <Kpi label="رویدادهای بی‌ثبت دفتری" value={toFaDigits(data.unpostedEvents)} tone={data.unpostedEvents ? "warn" : "good"} />
            <Kpi label="کمک‌های غیرنقدی" value={toFaDigits(data.donations.inKindCount)} />
          </div>
          {data.banks.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-bold text-muted-foreground">مانده کتابی حساب‌های بانکی</p>
              {data.banks.map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                  <span className="text-xs">{b.bankName} — {b.labelFa}</span>
                  <span className="font-bold ltr-iso">{formatMoney(b.bookBalanceToman)}</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            تمایز مفاهیم: «مانده دفتری» جمع سطرهای دوبل است؛ «نقد در دسترس» فقط مانده حساب‌های بانکی؛ «وجوه مقیدشده» بدهی وجوه اهدافی است که هنوز هزینه نشده‌اند و در درآمد قابل برداشت نیستند.
          </p>
          {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
