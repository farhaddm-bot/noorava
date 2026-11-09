"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Plus, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; workOrderNo: string; titleFa: string; targetQty: number; producedQty: number;
  status: string; priority: string; dueOn: string | null;
  product: { nameFa: string; sku: string } | null;
  workshop: { nameFa: string } | null;
  _count: { tasks: number; inspections: number };
}
interface Overview { openOrders: number; inProgress: number; qualityHold: number; backlogQty: number; activeProducers: number }

export function ProductionPanel({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [producers, setProducers] = useState<Array<{ id: string; name: string }>>([]);
  const [products, setProducts] = useState<Array<{ id: string; nameFa: string }>>([]);
  const [form, setForm] = useState({ titleFa: "", productId: "", targetQty: "10", dueOn: "" });

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: "1", pageSize: "50" });
    if (q.trim()) params.set("q", q.trim());
    fetch(`/api/v1/office/production/work-orders?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setRows(j?.data ?? []))
      .catch(() => setRows([]));
    fetch("/api/v1/office/production/overview", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setOverview(j?.data ?? null)).catch(() => setOverview(null));
    fetch("/api/v1/office/producers?pageSize=50", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setProducers((j?.data ?? []).map((p: { id: string; person: { firstName: string; lastName: string } }) => ({ id: p.id, name: `${p.person.firstName} ${p.person.lastName}` }))))
      .catch(() => undefined);
    fetch("/api/v1/office/products?pageSize=50", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setProducts((j?.data ?? []).map((p: { id: string; nameFa: string }) => ({ id: p.id, nameFa: p.nameFa }))))
      .catch(() => undefined);
  }, [q]);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/production/work-orders", { method: "POST", body: {
        titleFa: form.titleFa, productId: form.productId || undefined,
        targetQty: Number(form.targetQty), dueOn: form.dueOn || undefined,
      }});
      setOpen(false); load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-5">
        {[["دستور کار باز", overview?.openOrders ?? 0], ["در حال تولید", overview?.inProgress ?? 0], ["توقف کیفی", overview?.qualityHold ?? 0], ["مانده تولید (تکلیف)", overview?.backlogQty ?? 0], ["تولیدگر فعال", overview?.activeProducers ?? 0]].map(([l, v]) => (
          <Card key={l as string}><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{l as string}</p>
            <p className="text-xl font-extrabold">{toFaDigits(v as number)}</p>
          </CardContent></Card>
        ))}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی دستور کار…" value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" />
          </div>
          {canManage && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button><Plus className="me-1 h-4 w-4" /> دستور کار جدید</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>ایجاد دستور کار تولید</DialogTitle></DialogHeader>
                <div className="space-y-3 text-sm">
                  <Input placeholder="عنوان (مثلاً: تولید ۲۰ کیف بافت)" value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} />
                  <select className="w-full rounded-md border bg-background p-2 text-sm" value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
                    <option value="">محصول هدف (اختیاری)…</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.nameFa}</option>)}
                  </select>
                  <Input placeholder="تعداد هدف" inputMode="numeric" value={form.targetQty} onChange={(e) => setForm({ ...form, targetQty: e.target.value })} />
                  <Input type="date" value={form.dueOn} onChange={(e) => setForm({ ...form, dueOn: e.target.value })} />
                  {msg && <p className="text-destructive text-xs">{msg}</p>}
                  <Button className="w-full" onClick={create} disabled={busy || !form.titleFa}>{busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} ایجاد</Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </CardContent>
      </Card>

      <Card><CardContent className="p-0">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b bg-muted/40 text-muted-foreground">
            <th className="p-3 text-start">کد</th><th className="p-3 text-start">عنوان</th>
            <th className="p-3 text-start">محصول</th><th className="p-3 text-start">وضعیت</th>
            <th className="p-3 text-start">تولید</th><th className="p-3 text-start">سررسید</th>
          </tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="p-3 ltr-iso"><Link className="text-primary hover:underline" href={`/office/production/work-orders/${r.id}`}>{r.workOrderNo}</Link></td>
                <td className="p-3 font-medium">{r.titleFa}</td>
                <td className="p-3 text-xs">{r.product?.nameFa ?? "—"}</td>
                <td className="p-3"><StatusBadge family="workorder" value={r.status} /></td>
                <td className="p-3 ltr-iso text-xs">{toFaDigits(r.producedQty)}/{toFaDigits(r.targetQty)}</td>
                <td className="p-3 text-xs">{r.dueOn ? formatJalali(r.dueOn) : "—"}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">دستور کاری یافت نشد.</td></tr>}
            {!rows && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">در حال بارگذاری…</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}
