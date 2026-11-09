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
import { groupDigits } from "@/lib/money";

interface Row {
  id: string; productNo: string; nameFa: string; sku: string; slug: string; kind: string; status: string;
  priceToman: number; stockQty: number | null;
  category: { nameFa: string }; producer: { person: { firstName: string; lastName: string } } | null;
}

const KIND_FA: Record<string, string> = { physical: "فیزیکی", handmade: "دست‌ساز", made_to_order: "سفارشی", limited_stock: "موجودی محدود" };

export function ProductsPanel({ perms }: { perms: { create: boolean; update: boolean; publish: boolean; archive: boolean; categoryManage: boolean } }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [categories, setCategories] = useState<Array<{ id: string; nameFa: string }>>([]);
  const [producers, setProducers] = useState<Array<{ id: string; name: string }>>([]);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ nameFa: "", categoryId: "", producerId: "", priceToman: "", costToman: "0", kind: "handmade", descriptionFa: "", storyFa: "", weightGrams: "500" });

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: "1", pageSize: "60" });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    fetch(`/api/v1/office/products?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setRows(j?.data ?? [])).catch(() => setRows([]));
    fetch("/api/v1/office/product-categories", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setCategories(j?.data ?? [])).catch(() => undefined);
    fetch("/api/v1/office/producers?pageSize=50", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setProducers((j?.data ?? []).map((p: { id: string; person: { firstName: string; lastName: string } }) => ({ id: p.id, name: `${p.person.firstName} ${p.person.lastName}` }))))
      .catch(() => undefined);
  }, [q, status]);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/products", { method: "POST", body: {
        nameFa: form.nameFa, categoryId: form.categoryId, producerId: form.producerId || undefined,
        priceToman: Number(form.priceToman), costToman: Number(form.costToman), kind: form.kind,
        descriptionFa: form.descriptionFa || undefined, storyFa: form.storyFa || undefined,
        weightGrams: Number(form.weightGrams) || undefined,
      }});
      setOpen(false); load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const act = async (id: string, action: "publish" | "archive") => {
    try {
      await apiFetch(`/api/v1/office/products/${id}/${action}`, { method: "POST" });
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی محصول…" value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-36"><SelectValue placeholder="همه" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              <SelectItem value="draft">پیش‌نویس</SelectItem>
              <SelectItem value="published">منتشرشده</SelectItem>
              <SelectItem value="archived">بایگانی</SelectItem>
            </SelectContent>
          </Select>
          {perms.create && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button><Plus className="me-1 h-4 w-4" /> محصول جدید</Button></DialogTrigger>
              <DialogContent className="max-h-[85vh] overflow-y-auto">
                <DialogHeader><DialogTitle>ایجاد محصول</DialogTitle></DialogHeader>
                <div className="space-y-3 text-sm">
                  <Input placeholder="نام محصول" value={form.nameFa} onChange={(e) => setForm({ ...form, nameFa: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <select className="rounded-md border bg-background p-2" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                      <option value="">دسته…</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.nameFa}</option>)}
                    </select>
                    <select className="rounded-md border bg-background p-2" value={form.producerId} onChange={(e) => setForm({ ...form, producerId: e.target.value })}>
                      <option value="">تولیدگر…</option>
                      {producers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <select className="rounded-md border bg-background p-2" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                      {Object.entries(KIND_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <Input placeholder="وزن (گرم)" inputMode="numeric" value={form.weightGrams} onChange={(e) => setForm({ ...form, weightGrams: e.target.value })} />
                    <Input placeholder="قیمت فروش (تومان)" inputMode="numeric" value={form.priceToman} onChange={(e) => setForm({ ...form, priceToman: e.target.value })} />
                    <Input placeholder="بهای تمام‌شده" inputMode="numeric" value={form.costToman} onChange={(e) => setForm({ ...form, costToman: e.target.value })} />
                  </div>
                  <Textarea placeholder="شرح" value={form.descriptionFa} onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })} />
                  <Textarea placeholder="داستان سازنده (نمایش در فروشگاه)" value={form.storyFa} onChange={(e) => setForm({ ...form, storyFa: e.target.value })} />
                  {msg && <p className="text-destructive text-xs">{msg}</p>}
                  <Button className="w-full" onClick={create} disabled={busy || !form.nameFa || !form.categoryId || !form.priceToman}>
                    {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} ایجاد (پیش‌نویس)
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </CardContent>
      </Card>

      {msg && <p className="text-destructive text-sm">{msg}</p>}

      <Card><CardContent className="p-0">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b bg-muted/40 text-muted-foreground">
            <th className="p-3 text-start">کد</th><th className="p-3 text-start">محصول</th>
            <th className="p-3 text-start">دسته</th><th className="p-3 text-start">تولیدگر</th>
            <th className="p-3 text-start">قیمت</th><th className="p-3 text-start">موجودی</th>
            <th className="p-3 text-start">وضعیت</th><th className="p-3 text-start">اقدام</th>
          </tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="p-3 ltr-iso text-xs"><Link className="text-primary hover:underline" href={`/office/products/${r.id}`}>{r.sku}</Link></td>
                <td className="p-3 font-medium">{r.nameFa}<span className="ms-1 text-xs text-muted-foreground">({KIND_FA[r.kind] ?? r.kind})</span></td>
                <td className="p-3 text-xs">{r.category.nameFa}</td>
                <td className="p-3 text-xs">{r.producer ? `${r.producer.person.firstName} ${r.producer.person.lastName}` : "—"}</td>
                <td className="p-3 ltr-iso text-xs">{groupDigits(r.priceToman)}</td>
                <td className="p-3 text-xs">{r.stockQty === null ? "سفارشی" : r.stockQty <= 5 ? <span className="text-state-warning">کم ({r.stockQty})</span> : r.stockQty}</td>
                <td className="p-3"><StatusBadge family="product" value={r.status} /></td>
                <td className="p-3 space-x-1 rtl:space-x-reverse">
                  {perms.publish && r.status === "draft" && <Button size="sm" variant="outline" onClick={() => act(r.id, "publish")}>انتشار</Button>}
                  {perms.archive && r.status !== "archived" && <Button size="sm" variant="ghost" onClick={() => act(r.id, "archive")}>بایگانی</Button>}
                </td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">محصولی یافت نشد.</td></tr>}
            {!rows && <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">در حال بارگذاری…</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}