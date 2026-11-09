"use client";

/**
 * Financial reports (STAGE 5 §11) — 11 reports with date filters, permission-
 * gated viewing and CSV export (finance.report.view / finance.report.export).
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Download } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { formatJalali, toFaDigits } from "@/lib/jalali";

const REPORTS: Array<{ kind: string; labelFa: string }> = [
  { kind: "income_statement", labelFa: "صورت سود و زیان (درآمد − هزینه)" },
  { kind: "balance_sheet", labelFa: "ترازنامه" },
  { kind: "cash_flow", labelFa: "گردش وجوه نقد" },
  { kind: "donations", labelFa: "گزارش کمک‌های مالی" },
  { kind: "campaigns", labelFa: "گزارش کمپین‌ها" },
  { kind: "expenses", labelFa: "گزارش هزینه‌ها" },
  { kind: "case_disbursements", labelFa: "گزارش پرداخت‌های حمایتی" },
  { kind: "producer_payouts", labelFa: "گزارش تسویهٔ تولیدکنندگان" },
  { kind: "bank_reconciliation", labelFa: "گزارش مغایرت‌گیری بانکی" },
  { kind: "general_ledger", labelFa: "دفتر کل" },
  { kind: "period_comparison", labelFa: "مقایسهٔ دوره‌ها" },
];

function Rows({ data }: { data: any }) {
  if (!data || typeof data !== "object") return null;
  if (data.incomeLines) {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border p-3">
          <p className="mb-1 text-[11px] font-bold text-emerald-700">درآمدها</p>
          {data.incomeLines.map((l: { kind: string; amountToman: number }) => (
            <p key={l.kind} className="flex justify-between text-xs"><span>{l.kind}</span><span className="ltr-iso">{formatMoney(l.amountToman)}</span></p>
          ))}
          <p className="mt-1 flex justify-between border-t pt-1 text-xs font-bold"><span>جمع درآمد</span><span className="ltr-iso">{formatMoney(data.totalIncomeToman)}</span></p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="mb-1 text-[11px] font-bold text-red-700">هزینه‌ها</p>
          {data.expenseLines.map((l: { kind: string; amountToman: number }) => (
            <p key={l.kind} className="flex justify-between text-xs"><span>{l.kind}</span><span className="ltr-iso">{formatMoney(l.amountToman)}</span></p>
          ))}
          <p className="mt-1 flex justify-between border-t pt-1 text-xs font-bold"><span>جمع هزینه</span><span className="ltr-iso">{formatMoney(data.totalExpenseToman)}</span></p>
          <p className="mt-1 flex justify-between text-xs font-extrabold"><span>خالص</span><span className="ltr-iso">{formatMoney(data.netToman)}</span></p>
        </div>
      </div>
    );
  }
  if (data.assets) {
    return (
      <div className="grid gap-2 sm:grid-cols-3">
        {[["دارایی‌ها", data.assets], ["بدهی‌ها", data.liabilities], ["خالص دارایی", data.equity]].map(([label, rows]) => (
          <div key={String(label)} className="rounded-lg border p-3">
            <p className="mb-1 text-[11px] font-bold">{String(label)}</p>
            {(rows as any[]).map((r) => (
              <p key={r.code} className="flex justify-between text-xs"><span><span className="ltr-iso">{r.code}</span> {r.nameFa}</span><span className="ltr-iso">{formatMoney(r.balanceToman)}</span></p>
            ))}
          </div>
        ))}
        <p className={`sm:col-span-3 text-xs font-bold ${data.balanced ? "text-emerald-700" : "text-red-600"}`}>
          تراز: {data.balanced ? "برقرار" : "نقض"} — دارایی {formatMoney(data.totalAssetsToman)} = بدهی {formatMoney(data.totalLiabilitiesToman)} + خالص {formatMoney(data.totalEquityToman)}
        </p>
      </div>
    );
  }
  if (data.byType) {
    return (
      <div className="space-y-1">
        {data.byType.map((r: { type: string; count: number; amountToman: number }) => (
          <p key={r.type} className="flex justify-between text-xs"><span>{r.type} ({toFaDigits(r.count)})</span><span className="ltr-iso">{formatMoney(r.amountToman)}</span></p>
        ))}
        <p className="flex justify-between border-t pt-1 text-xs font-bold"><span>جمع {toFaDigits(data.count)} کمک</span><span className="ltr-iso">{formatMoney(data.totalToman)}</span></p>
        {data.inKind && <p className="text-[11px] text-muted-foreground">غیرنقدی: {toFaDigits(data.inKind.count)} مورد (ارزش تخمینی {formatMoney(data.inKind.estimatedValueToman)}) — از محاسبات نقدی جدا است.</p>}
      </div>
    );
  }
  if (data.banks) {
    return (
      <div className="space-y-1">
        {data.banks.map((b: { labelFa: string; bookBalanceToman: number; statementBalanceToman: number; diffToman: number; unmatched: number; matched: number; ignored: number }) => (
          <div key={b.labelFa} className="flex flex-wrap justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
            <span className="font-bold">{b.labelFa}</span>
            <span>کتاب: <b className="ltr-iso">{formatMoney(b.bookBalanceToman)}</b></span>
            <span>صورت‌حساب: <b className="ltr-iso">{formatMoney(b.statementBalanceToman)}</b></span>
            <span className={b.diffToman === 0 ? "text-emerald-700" : "text-red-600"}>اختلاف: <b className="ltr-iso">{formatMoney(b.diffToman)}</b></span>
            <span className="text-muted-foreground">{toFaDigits(b.unmatched)} بی‌مطابقت · {toFaDigits(b.matched)} مطابق · {toFaDigits(b.ignored)} بی‌اثر</span>
          </div>
        ))}
      </div>
    );
  }
  if (data.rows && data.totalDebitToman !== undefined) {
    return (
      <div className="max-h-80 overflow-y-auto rounded-lg border">
        <div className="grid grid-cols-6 gap-1 border-b bg-muted/50 px-2 py-1 text-[10px] font-bold text-muted-foreground">
          <span>شماره</span><span>تاریخ</span><span>حساب</span><span>بدهکار</span><span>بستانکار</span><span>شرح</span>
        </div>
        {data.rows.map((r: { txnNo: string; date: string; accountCode: string; accountNameFa: string; debitToman: number; creditToman: number; description: string }, i: number) => (
          <div key={i} className="grid grid-cols-6 gap-1 border-b px-2 py-1 text-[11px] last:border-0">
            <span className="ltr-iso">{r.txnNo}</span>
            <span className="ltr-iso">{formatJalali(new Date(r.date))}</span>
            <span><span className="ltr-iso">{r.accountCode}</span> {r.accountNameFa}</span>
            <span className="ltr-iso">{r.debitToman ? formatMoney(r.debitToman) : "—"}</span>
            <span className="ltr-iso">{r.creditToman ? formatMoney(r.creditToman) : "—"}</span>
            <span className="text-muted-foreground">{r.description.slice(0, 30)}</span>
          </div>
        ))}
        <p className="px-2 py-1 text-xs font-bold">جمع بدهکار {formatMoney(data.totalDebitToman)} · جمع بستانکار {formatMoney(data.totalCreditToman)}</p>
      </div>
    );
  }
  if (data.campaigns) {
    return (
      <div className="space-y-1">
        {data.campaigns.map((c: { campaignNo: string; titleFa: string; status: string; goalToman: number; collectedToman: number; percent: number | null }) => (
          <div key={c.campaignNo} className="flex flex-wrap justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
            <span className="font-bold">{c.titleFa}</span>
            <span>هدف: <span className="ltr-iso">{formatMoney(c.goalToman)}</span></span>
            <span>جمع‌شده: <b className="ltr-iso">{formatMoney(c.collectedToman)}</b>{c.percent !== null ? ` (${toFaDigits(c.percent)}٪)` : ""}</span>
          </div>
        ))}
      </div>
    );
  }
  if (data.payouts) {
    return (
      <div className="space-y-1">
        {data.payouts.map((p: { payoutNo: string; producerName: string; status: string; amountToman: number; paidAt: string | null }) => (
          <p key={p.payoutNo} className="flex justify-between text-xs">
            <span><span className="ltr-iso">{p.payoutNo}</span> · {p.producerName} · {p.status}</span>
            <span className="ltr-iso">{formatMoney(p.amountToman)}</span>
          </p>
        ))}
      </div>
    );
  }
  if (data.current && data.previous) {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {["current", "previous"].map((k) => (
          <div key={k} className="rounded-lg border p-3 text-xs">
            <p className="mb-1 font-bold">{k === "current" ? "دورهٔ جاری" : "دورهٔ قبل"}</p>
            <p className="flex justify-between"><span>درآمد</span><span className="ltr-iso">{formatMoney(data[k].incomeToman)}</span></p>
            <p className="flex justify-between"><span>هزینه</span><span className="ltr-iso">{formatMoney(data[k].expenseToman)}</span></p>
            <p className="flex justify-between font-bold"><span>خالص</span><span className="ltr-iso">{formatMoney(data[k].netToman)}</span></p>
          </div>
        ))}
        <p className="text-xs sm:col-span-2">تغییر: درآمد <span className="ltr-iso">{formatMoney(data.change.incomeToman)}</span> · هزینه <span className="ltr-iso">{formatMoney(data.change.expenseToman)}</span> · خالص <span className="ltr-iso">{formatMoney(data.change.netToman)}</span></p>
      </div>
    );
  }
  if (data.flows) {
    return (
      <div className="space-y-1">
        <p className="text-xs">ورودی <b className="ltr-iso text-emerald-700">{formatMoney(data.inflowToman)}</b> · خروجی <b className="ltr-iso text-red-700">{formatMoney(data.outflowToman)}</b> · خالص <b className="ltr-iso">{formatMoney(data.netToman)}</b></p>
        <div className="max-h-60 space-y-1 overflow-y-auto">
          {data.flows.map((f: { txnNo: string; direction: string; amountToman: number; description: string }, i: number) => (
            <p key={i} className="flex justify-between text-[11px]">
              <span className="ltr-iso">{f.txnNo}</span>
              <span className={f.direction === "in" ? "text-emerald-700" : "text-red-700"}>{f.direction === "in" ? "+" : "−"}{formatMoney(f.amountToman)}</span>
            </p>
          ))}
        </div>
      </div>
    );
  }
  if (data.byCategory) {
    return (
      <div className="space-y-1">
        {data.byCategory.map((r: { category: string; amountToman: number }) => (
          <p key={r.category} className="flex justify-between text-xs"><span>{r.category}</span><span className="ltr-iso">{formatMoney(r.amountToman)}</span></p>
        ))}
        <p className="flex justify-between border-t pt-1 text-xs font-bold"><span>جمع {toFaDigits(data.count)} تراکنش</span><span className="ltr-iso">{formatMoney(data.totalToman)}</span></p>
      </div>
    );
  }
  if (data.byStatus) {
    return (
      <div className="space-y-1">
        {data.byStatus.map((r: { status: string; count: number; amountToman: number }) => (
          <p key={r.status} className="flex justify-between text-xs"><span>{r.status} ({toFaDigits(r.count)})</span><span className="ltr-iso">{formatMoney(r.amountToman)}</span></p>
        ))}
        {"totalPaidToman" in data && <p className="flex justify-between border-t pt-1 text-xs font-bold"><span>جمع پرداخت‌شده</span><span className="ltr-iso">{formatMoney(data.totalPaidToman)}</span></p>}
      </div>
    );
  }
  return <pre className="max-h-60 overflow-auto rounded-lg bg-muted/40 p-2 text-[10px] ltr-iso">{JSON.stringify(data, null, 1).slice(0, 2000)}</pre>;
}

export function FinanceReportsView() {
  const [kind, setKind] = useState("income_statement");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = useCallback(async () => {
    setBusy(true); setErr("");
    const sp = new URLSearchParams({ kind });
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    try {
      const j = await fetch(`/api/v1/office/finance/reports?${sp}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json());
      if (j?.ok) setData(j.data);
      else setErr(j?.error?.userMessage ?? "خطا");
    } catch { setErr("خطا"); }
    finally { setBusy(false); }
  }, [kind, from, to]);
  useEffect(() => { run(); }, [run]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Select value={kind} onValueChange={setKind}>
            <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
            <SelectContent>{REPORTS.map((r) => <SelectItem key={r.kind} value={r.kind}>{r.labelFa}</SelectItem>)}</SelectContent>
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-36 ltr-iso" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-36 ltr-iso" />
          <Button size="sm" variant="outline" disabled={busy} onClick={run}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} اجرا</Button>
          <a href={`/api/v1/office/finance/reports?kind=${kind}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}&format=csv`} download>
            <Button size="sm" variant="outline"><Download className="me-1 h-4 w-4" /> CSV</Button>
          </a>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-[13px]">
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
        <Rows data={data} />
      </CardContent>
    </Card>
  );
}
