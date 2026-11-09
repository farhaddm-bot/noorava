"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Plus, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string;
  caseNo: string;
  title: string;
  categoryCode: string;
  status: string;
  statusFa: string;
  priority: string;
  priorityFa: string;
  beneficiaryName: string;
  beneficiaryId: string;
  beneficiaryCode: string;
  requestedAmountToman: number | null;
  approvedAmountToman: number | null;
  paidAmountToman: number;
  openedAt: string;
  workerIds: string[];
}

const STATUSES = [
  ["", "همه وضعیت‌ها"], ["registered", "ثبت‌شده"], ["initial_review", "بررسی اولیه"],
  ["social_assessment", "ارزیابی اجتماعی"], ["document_verification", "بررسی مدارک"],
  ["financial_evaluation", "ارزیابی مالی"], ["awaiting_approval", "در انتظار تأیید"],
  ["approved", "تأییدشده"], ["funding", "تأمین اعتبار"], ["in_delivery", "در حال پرداخت"],
  ["follow_up", "پیگیری"], ["suspended", "معلق"], ["returned", "بازگشت‌خورده"],
  ["closed", "بسته"], ["rejected", "ردشده"],
] as const;
const CATEGORIES = [
  ["", "همه دسته‌ها"], ["medical", "درمان"], ["housing", "مسکن"], ["education", "آموزش"],
  ["livelihood", "امرار معاش"], ["essential", "نیازهای ضروری"], ["employment", "اشتغال"],
  ["equipment", "تجهیزات"], ["emergency", "اضطراری"], ["other", "سایر"],
] as const;

export function CaseTable({ canCreate }: { canCreate: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [mine, setMine] = useState(false);
  const pageSize = 20;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    if (category) params.set("category", category);
    if (mine) params.set("mine", "true");
    apiFetch<Row[]>(`/api/v1/office/cases?${params.toString()}`)
      .then((d) => {
        if (!cancelled) setRows(d);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    fetch(`/api/v1/office/cases?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled) setTotal(j?.meta?.total ?? 0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [page, q, status, category, mine]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-44 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="شماره پرونده یا نام…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          <Select value={status || "all"} onValueChange={(v) => { setStatus(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUSES.map(([code, label]) => <SelectItem key={code || "all"} value={code || "all"}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={category || "all"} onValueChange={(v) => { setCategory(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CATEGORIES.map(([code, label]) => <SelectItem key={code || "all"} value={code || "all"}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className="flex cursor-pointer items-center gap-1.5 text-sm text-muted-foreground">
            <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} />
            پرونده‌های من
          </label>
          {canCreate && (
            <Button asChild>
              <Link href="/office/cases/new"><Plus className="h-4 w-4" /> پرونده جدید</Link>
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">پرونده‌ای یافت نشد.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="px-4 py-3 text-start font-medium">شماره</th>
                    <th className="px-4 py-3 text-start font-medium">عنوان</th>
                    <th className="px-4 py-3 text-start font-medium">همراه نور</th>
                    <th className="px-4 py-3 text-start font-medium">دسته</th>
                    <th className="px-4 py-3 text-start font-medium">وضعیت</th>
                    <th className="px-4 py-3 text-start font-medium">اولویت</th>
                    <th className="px-4 py-3 text-start font-medium">مبلغ مصوب</th>
                    <th className="px-4 py-3 text-start font-medium">افتتاح</th>
                    <th className="px-4 py-3 text-start font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3 text-xs font-bold ltr-iso">{c.caseNo}</td>
                      <td className="px-4 py-3 max-w-52 truncate">{c.title}</td>
                      <td className="px-4 py-3 text-xs">{c.beneficiaryName} <span className="text-muted-foreground ltr-iso">{c.beneficiaryCode}</span></td>
                      <td className="px-4 py-3 text-xs">{CATEGORIES.find(([k]) => k === c.categoryCode)?.[1] ?? c.categoryCode}</td>
                      <td className="px-4 py-3"><StatusBadge family="case" value={c.status} label={c.statusFa} /></td>
                      <td className="px-4 py-3"><StatusBadge family="priority" value={c.priority} label={c.priorityFa} /></td>
                      <td className="px-4 py-3 text-xs ltr-iso">{c.approvedAmountToman != null ? formatMoney(c.approvedAmountToman) : "—"}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatJalali(c.openedAt)}</td>
                      <td className="px-4 py-3">
                        <Button asChild variant="ghost" size="sm"><Link href={`/office/cases/${c.id}`}>پرونده</Link></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>مجموع: {toFaDigits(total.toLocaleString("en-US"))} پرونده</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</Button>
          <span className="ltr-iso">صفحه {toFaDigits(page)}</span>
          <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage((p) => p + 1)}>بعدی</Button>
        </div>
      </div>
    </div>
  );
}
