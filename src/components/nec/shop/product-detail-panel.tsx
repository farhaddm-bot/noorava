"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Upload } from "lucide-react";
import { formatMoney, groupDigits } from "@/lib/money";

interface Product {
  id: string; productNo: string; nameFa: string; sku: string; slug: string; kind: string; status: string;
  descriptionFa: string | null; storyFa: string | null; priceToman: number; costToman: number;
  weightGrams: number | null; imagesJson: string | null; trackInventory: boolean; leadTimeDays: number | null;
  category: { nameFa: string };
  producer: { person: { firstName: string; lastName: string } } | null;
}

export function ProductDetailPanel({ productId, perms }: { productId: string; perms: { update: boolean; publish: boolean; archive: boolean } }) {
  const [p, setP] = useState<Product | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ nameFa: "", priceToman: "", costToman: "0", descriptionFa: "", storyFa: "", shippingNotes: "" });

  const load = useCallback(() => {
    fetch(`/api/v1/office/products/${productId}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        const d = j?.data;
        if (d) {
          setP(d);
          setForm({ nameFa: d.nameFa, priceToman: String(d.priceToman), costToman: String(d.costToman), descriptionFa: d.descriptionFa ?? "", storyFa: d.storyFa ?? "", shippingNotes: d.shippingNotes ?? "" });
        }
      })
      .catch(() => setP(null));
  }, [productId]);
  useEffect(load, [load]);

  const save = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(`/api/v1/office/products/${productId}`, { method: "PATCH", body: {
        nameFa: form.nameFa, priceToman: Number(form.priceToman), costToman: Number(form.costToman),
        descriptionFa: form.descriptionFa || undefined, storyFa: form.storyFa || undefined,
        shippingNotes: form.shippingNotes || undefined,
      }});
      setMsg("ذخیره شد."); load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const act = async (action: "publish" | "archive") => {
    setBusy(true); setMsg("");
    try { await apiFetch(`/api/v1/office/products/${productId}/${action}`, { method: "POST" }); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const upload = async (file: File) => {
    setBusy(true); setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const csrf = document.cookie.split("; ").find((c) => c.startsWith("nec_csrf="))?.split("=")[1] ?? "";
      const res = await fetch(`/api/v1/office/products/${productId}/images`, {
        method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrf }, body: fd,
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j?.error?.userMessage ?? "خطا در بارگذاری تصویر");
      load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "خطا"); }
    finally { setBusy(false); }
  };

  if (!p) return <Card><CardContent className="p-8 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>;
  const images = p.imagesJson ? (JSON.parse(p.imagesJson) as string[]) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold">{p.nameFa}</h1>
            <StatusBadge family="product" value={p.status} />
          </div>
          <p className="text-sm text-muted-foreground ltr-iso">{p.sku} · {p.category.nameFa} · {p.kind}</p>
        </div>
        <div className="flex gap-2">
          {perms.publish && p.status === "draft" && <Button size="sm" onClick={() => act("publish")} disabled={busy}>انتشار در فروشگاه</Button>}
          {perms.archive && p.status !== "archived" && <Button size="sm" variant="outline" onClick={() => act("archive")} disabled={busy}>بایگانی</Button>}
        </div>
      </div>
      {msg && <p className="text-sm text-destructive">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardContent className="space-y-3 p-4">
          <p className="text-sm font-bold">تصاویر</p>
          <div className="flex flex-wrap gap-2">
            {images.map((img) => (
              <div key={img} className="relative h-20 w-20 overflow-hidden rounded-lg border bg-muted">
                { }
                <img src={img} alt={p.nameFa} className="h-full w-full object-cover" />
              </div>
            ))}
            {perms.update && (
              <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed text-muted-foreground hover:bg-muted/40">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
                <span className="text-[10px]">افزودن</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
              </label>
            )}
          </div>
          <p className="text-xs text-muted-foreground">تصاویر با بررسی بایت‌های جادویی ذخیره می‌شوند (۲ مگابایت، JPG/PNG/WEBP).</p>
        </CardContent></Card>

        <Card><CardContent className="space-y-3 p-4">
          <p className="text-sm font-bold">ویرایش</p>
          <Input value={form.nameFa} onChange={(e) => setForm({ ...form, nameFa: e.target.value })} disabled={!perms.update} />
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="قیمت (تومان)" inputMode="numeric" value={form.priceToman} onChange={(e) => setForm({ ...form, priceToman: e.target.value })} disabled={!perms.update} />
            <Input placeholder="بهای تمام‌شده" inputMode="numeric" value={form.costToman} onChange={(e) => setForm({ ...form, costToman: e.target.value })} disabled={!perms.update} />
          </div>
          <Textarea placeholder="شرح" value={form.descriptionFa} onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })} disabled={!perms.update} />
          <Textarea placeholder="داستان سازنده" value={form.storyFa} onChange={(e) => setForm({ ...form, storyFa: e.target.value })} disabled={!perms.update} />
          <Input placeholder="توضیحات ارسال" value={form.shippingNotes} onChange={(e) => setForm({ ...form, shippingNotes: e.target.value })} disabled={!perms.update} />
          {perms.update && <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} ذخیره</Button>}
        </CardContent></Card>
      </div>

      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">کد محصول: <span className="ltr-iso">{p.productNo}</span></Badge>
        <Badge variant="outline">قیمت فروش: {formatMoney(p.priceToman)}</Badge>
        <Badge variant="outline">بهای تمام‌شده: {groupDigits(p.costToman)}</Badge>
        {p.trackInventory && <Badge variant="outline">مدیریت موجودی</Badge>}
        {p.leadTimeDays && <Badge variant="outline">مهلت ساخت: {p.leadTimeDays} روز</Badge>}
        {p.producer && <Badge variant="outline">تولیدگر: {p.producer.person.firstName} {p.producer.person.lastName}</Badge>}
      </div>
    </div>
  );
}