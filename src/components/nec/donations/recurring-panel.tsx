"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, PlayCircle, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; planNo: string; donorLabel: string; donorProfileId: string; amountToman: number;
  frequency: string; status: string; restriction: string; nextChargeAt: string | null; lastChargeAt: string | null;
  failureCount: number; startOn: string; endOn: string | null;
}

const STATUS_FA: Record<string, string> = { active: "فعال", paused: "متوقف", cancelled: "لغوشده", completed: "تکمیل" };
const FREQ_FA: Record<string, string> = { daily: "روزانه", weekly: "هفتگی", monthly: "ماهانه" };

export function RecurringPanel({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [runResult, setRunResult] = useState<string | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    fetch(`/api/v1/office/recurring?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { setRows(j?.data ?? []); setTotal(j?.meta?.total ?? 0); })
      .catch(() => setRows([]));
  }, [page, q, status]);
  useEffect(load, [load]);

  const runCharges = async (force: boolean) => {
    setBusy("run"); setMsg(""); setRunResult(null);
    try {
      const res = await apiFetch<{ due: number; succeeded: number; failed: number; paused: number }>("/api/v1/office/recurring/run", { method: "POST", body: { force } });
      setRunResult(`اجرای شارژ: ${toFaDigits(res.due)} طرح سررسید — ${toFaDigits(res.succeeded)} موفق، ${toFaDigits(res.failed)} ناموفق، ${toFaDigits(res.paused)} متوقف‌شده`);
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا در اجرا");
    } finally {
      setBusy("");
    }
  };

  const act = async (id: string, action: string) => {
    setBusy(`${id}-${action}`); setMsg("");
    try {
      const body: Record<string, unknown> = { action };
      if (action === "cancel") body.reason = prompt("دلیل لغو:") ?? "لغو توسط دفتر";
      await apiFetch(`/api/v1/office/recurring/${id}/actions`, { method: "POST", body });
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی طرح یا خیر…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-40"><SelectValue placeholder="همه وضعیت‌ها" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              {Object.entries(STATUS_FA).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          {canManage && (
            <>
              <Button variant="outline" disabled={busy === "run"} onClick={() => runCharges(false)}>
                {busy === "run" ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <PlayCircle className="me-1 h-4 w-4" />} اجرای شارژهای سررسید
              </Button>
              <Button variant="ghost" disabled={busy === "run"} onClick={() => runCharges(true)}>اجرای آزمایشی (اجباری)</Button>
            </>
          )}
        </CardContent>
      </Card>

      {runResult && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ltr-iso">{runResult}</p>}
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">طرحی یافت نشد.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="p-3 text-start font-medium">کد طرح</th>
                    <th className="p-3 text-start font-medium">خیر</th>
                    <th className="p-3 text-start font-medium">مبلغ</th>
                    <th className="p-3 text-start font-medium">دوره</th>
                    <th className="p-3 text-start font-medium">شارژ بعدی</th>
                    <th className="p-3 text-start font-medium">خطاها</th>
                    <th className="p-3 text-start font-medium">وضعیت</th>
                    {canManage && <th className="p-3 text-start font-medium">اقدامات</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className="border-b transition-colors hover:bg-muted/30">
                      <td className="p-3 ltr-iso font-medium">{p.planNo}</td>
                      <td className="p-3">{p.donorLabel}</td>
                      <td className="p-3 ltr-iso">{formatMoney(p.amountToman)}</td>
                      <td className="p-3">{FREQ_FA[p.frequency] ?? p.frequency}</td>
                      <td className="p-3 text-muted-foreground">{p.nextChargeAt ? formatJalali(p.nextChargeAt) : "—"}</td>
                      <td className="p-3">{p.failureCount > 0 ? <Badge variant="destructive">{toFaDigits(p.failureCount)}</Badge> : "—"}</td>
                      <td className="p-3"><Badge variant={p.status === "active" ? "secondary" : p.status === "paused" ? "destructive" : "outline"}>{STATUS_FA[p.status] ?? p.status}</Badge></td>
                      {canManage && (
                        <td className="p-3">
                          <span className="flex gap-1">
                            {p.status === "active" && <Button size="sm" variant="outline" disabled={busy.startsWith(p.id)} onClick={() => act(p.id, "pause")}>توقف</Button>}
                            {p.status === "paused" && <Button size="sm" variant="outline" disabled={busy.startsWith(p.id)} onClick={() => act(p.id, "resume")}>ادامه</Button>}
                            {["active", "paused"].includes(p.status) && <Button size="sm" variant="ghost" disabled={busy.startsWith(p.id)} onClick={() => act(p.id, "cancel")}>لغو</Button>}
                          </span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        شارژ طرح‌ها از مرجعِ بانکیِ درگاه (بدون ذخیرهٔ اطلاعات کارت) انجام می‌شود؛ پرداخت ناموفق پس از ۳ روز تلاش مجدد دارد و پس از ۳ خطای پیاپی، طرح متوقف و خیر مطلع می‌شود.
      </p>
    </div>
  );
}
