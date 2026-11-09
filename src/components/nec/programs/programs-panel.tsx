"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Plus, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; programNo: string; titleFa: string; category: string; status: string;
  startDate: string; endDate: string; capacity: number; budgetToman: number;
  _count: { enrollments: number };
}

const CATEGORY_FA: Record<string, string> = {
  vocational_training: "آموزش حرفه‌ای", handicrafts: "صنایع دستی", home_production: "تولید خانگی",
  employment: "اشتغال", entrepreneurship: "کارآفرینی", equipment_support: "حمایت تجهیزی", business_development: "توسعه کسب‌وکار",
};

export function ProgramsPanel({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ titleFa: "", descriptionFa: "", category: "handicrafts", startDate: "", endDate: "", capacity: "10", budgetToman: "0", objectives: "", targetAudience: "", eligibilityCriteria: "" });

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: "1", pageSize: "50" });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    fetch(`/api/v1/office/programs?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setRows(j?.data ?? []))
      .catch(() => setRows([]));
  }, [q, status]);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/programs", { method: "POST", body: {
        ...form, capacity: Number(form.capacity), budgetToman: Number(form.budgetToman),
      }});
      setOpen(false);
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا در ایجاد برنامه");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی برنامه…" value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-40"><SelectValue placeholder="همه وضعیت‌ها" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="draft">پیش‌نویس</SelectItem>
              <SelectItem value="active">فعال</SelectItem>
              <SelectItem value="paused">متوقف</SelectItem>
              <SelectItem value="completed">تکمیل‌شده</SelectItem>
              <SelectItem value="cancelled">لغوشده</SelectItem>
              <SelectItem value="archived">بایگانی</SelectItem>
            </SelectContent>
          </Select>
          {canManage && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button><Plus className="me-1 h-4 w-4" /> برنامهٔ جدید</Button></DialogTrigger>
              <DialogContent className="max-h-[85vh] overflow-y-auto max-w-lg">
                <DialogHeader><DialogTitle>ایجاد برنامهٔ توانمندسازی</DialogTitle></DialogHeader>
                <div className="space-y-3 text-sm">
                  <Input placeholder="عنوان برنامه" value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} />
                  <Textarea placeholder="شرح برنامه (حداقل ۱۰ نویسه)" value={form.descriptionFa} onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })} />
                  <div className="grid grid-cols-2 gap-3">
                    <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(CATEGORY_FA).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Input placeholder="ظرفیت" inputMode="numeric" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
                    <div><label className="text-xs text-muted-foreground">شروع</label><Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
                    <div><label className="text-xs text-muted-foreground">پایان</label><Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div>
                    <Input placeholder="بودجه (تومان)" inputMode="numeric" value={form.budgetToman} onChange={(e) => setForm({ ...form, budgetToman: e.target.value })} />
                    <Input placeholder="مخاطب هدف" value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })} />
                  </div>
                  <Input placeholder="مقدمات و اهداف" value={form.objectives} onChange={(e) => setForm({ ...form, objectives: e.target.value })} />
                  <Input placeholder="شرایط پذیرش" value={form.eligibilityCriteria} onChange={(e) => setForm({ ...form, eligibilityCriteria: e.target.value })} />
                  {msg && <p className="text-destructive text-xs">{msg}</p>}
                  <Button className="w-full" onClick={create} disabled={busy || !form.titleFa || !form.descriptionFa || !form.startDate || !form.endDate}>
                    {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} ایجاد برنامه
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </CardContent>
      </Card>

      <Card><CardContent className="p-0">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b bg-muted/40 text-start text-muted-foreground">
            <th className="p-3 text-start">کد</th><th className="p-3 text-start">عنوان</th>
            <th className="p-3 text-start">دسته</th><th className="p-3 text-start">وضعیت</th>
            <th className="p-3 text-start">بازه</th><th className="p-3 text-start">شرکت‌کنندگان</th>
            <th className="p-3 text-start">بودجه</th>
          </tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="p-3 ltr-iso"><Link className="text-primary hover:underline" href={`/office/programs/${r.id}`}>{r.programNo}</Link></td>
                <td className="p-3 font-medium">{r.titleFa}</td>
                <td className="p-3">{CATEGORY_FA[r.category] ?? r.category}</td>
                <td className="p-3"><StatusBadge family="program" value={r.status} /></td>
                <td className="p-3 text-xs">{formatJalali(r.startDate)} — {formatJalali(r.endDate)}</td>
                <td className="p-3">{toFaDigits(r._count.enrollments)} / {toFaDigits(r.capacity)}</td>
                <td className="p-3">{formatMoney(r.budgetToman)}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">برنامه‌ای یافت نشد.</td></tr>}
            {!rows && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">در حال بارگذاری…</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}
