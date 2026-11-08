"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Batch {
  id: string; batchNo: string; gateway: string; periodStart: string; periodEnd: string;
  transactionCount: number; verifiedCount: number; failedCount: number; orphanCount: number;
  verifiedAmountToman: number; initiatedAmountToman: number; status: string; note: string | null; createdAt: string;
}
interface Report {
  window: { from: string; to: string };
  transactions: Array<{ status: string; count: number; totalToman: number }>;
  mismatchCount: number;
  mismatches: Array<{ txId: string; donationNo: string | null; issue: string }>;
  batches: Batch[];
}

const STATUS_FA: Record<string, string> = {
  success: "موفق", failed: "ناموفق", initiated: "آغازشده", redirected: "هدایت‌شده", expired: "منقضی", reversed: "برگشتی",
};

export function ReconciliationsPanel() {
  const [data, setData] = useState<Report | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/v1/office/reconciliations", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setData(j?.data ?? null))
      .catch(() => setData(null));
  }, []);
  useEffect(load, [load]);

  const closeBatch = async () => {
    setBusy(true); setMsg("");
    try {
      const note = prompt("یادداشت بسته (اختیاری):") ?? undefined;
      await apiFetch("/api/v1/office/reconciliations", { method: "POST", body: note ? { note } : {} });
      setMsg("دورهٔ مغایرت‌گیری بسته و ثبت شد.");
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            گزارش مغایرت‌گیری درگاه (۳۰ روز اخیر)
            <Button size="sm" disabled={busy} onClick={closeBatch}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} بستن دورهٔ جدید</Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-[13px]">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {data.transactions.map((t) => (
              <div key={t.status} className="rounded-lg bg-muted/40 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">{STATUS_FA[t.status] ?? t.status}</p>
                <p className="font-bold ltr-iso">{formatMoney(t.totalToman)}</p>
                <p className="text-[11px] text-muted-foreground">{toFaDigits(t.count)} تراکنش</p>
              </div>
            ))}
            <div className={`rounded-lg px-3 py-2 ${data.mismatchCount > 0 ? "bg-red-50" : "bg-emerald-50"}`}>
              <p className="text-[11px] text-muted-foreground">مغایرت‌ها</p>
              <p className={`font-bold ${data.mismatchCount > 0 ? "text-red-700" : "text-emerald-700"}`}>{toFaDigits(data.mismatchCount)}</p>
            </div>
          </div>
          {data.mismatches.length > 0 && (
            <div className="space-y-1 rounded-lg border border-red-200 bg-red-50/50 p-3 text-xs">
              <p className="font-bold text-red-700">فهرست مغایرت‌ها (حداکثر ۵۰ مورد):</p>
              {data.mismatches.map((m, i) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <span className="ltr-iso">{m.donationNo ?? m.txId}</span>
                  <span className="text-red-600">{m.issue}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">دوره‌های بسته‌شده</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-xs">
          {data.batches.length === 0 && <p className="text-muted-foreground">دوره‌ای بسته نشده است.</p>}
          {data.batches.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
              <span className="ltr-iso font-bold">{b.batchNo}</span>
              <Badge variant="secondary">{b.status === "closed" ? "بسته" : "باز"}</Badge>
              <span className="text-muted-foreground">{formatJalali(b.periodStart)} — {formatJalali(b.periodEnd)}</span>
              <span className="ltr-iso">تأییدشده: {formatMoney(b.verifiedAmountToman)}</span>
              <span>{toFaDigits(b.verifiedCount)} موفق / {toFaDigits(b.failedCount)} ناموفق</span>
              {b.orphanCount > 0 && <Badge variant="destructive">{toFaDigits(b.orphanCount)} مغایرت</Badge>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
