"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "./cart";
import { ensureCsrf, apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, Trash2 } from "lucide-react";
import { fa } from "./format";

interface Method { code: string; nameFa: string; baseCostToman: number; freeOverToman: number | null }

export function CheckoutClient({ methods }: { methods: Method[] }) {
  const router = useRouter();
  const items = useCart((s) => s.items);
  const setQty = useCart((s) => s.setQty);
  const remove = useCart((s) => s.remove);
  const clear = useCart((s) => s.clear);
  const [method, setMethod] = useState(methods[0]?.code ?? "");
  const [form, setForm] = useState({ contactName: "", contactPhone: "", province: "", city: "", postalCode: "", addressLine: "", customerNote: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => { ensureCsrf().catch(() => undefined); }, []);

  const itemsTotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const m = methods.find((x) => x.code === method);
  const shipping = m ? (m.freeOverToman !== null && itemsTotal >= m.freeOverToman ? 0 : m.baseCostToman) : 0;
  const total = itemsTotal + shipping;

  const submit = async () => {
    setBusy(true); setMsg("");
    try {
      const res = await apiFetch<{ orderNo: string; paymentUrl: string }>("/api/v1/shop/checkout", {
        method: "POST",
        body: {
          items: items.map((i) => ({ productId: i.productId, variantId: i.variantId || undefined, quantity: i.quantity })),
          shippingMethodCode: method,
          ...form,
        },
      });
      clear();
      router.push(res.paymentUrl);
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا در ثبت سفارش");
      setBusy(false);
    }
  };

  if (items.length === 0) {
    return (
      <Card><CardContent className="p-10 text-center text-muted-foreground">
        سبد خرید شما خالی است.
        <div className="mt-4"><a href="/shop" className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800">رفتن به فروشگاه</a></div>
      </CardContent></Card>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-5">
      <div className="space-y-4 md:col-span-3">
        <Card><CardContent className="space-y-2 p-4">
          <p className="mb-2 text-sm font-bold">اقلام سبد</p>
          {items.map((i) => (
            <div key={`${i.productId}:${i.variantId ?? ""}`} className="flex items-center gap-3 rounded-xl border p-2">
              {i.image && (
                 
                <img src={i.image} alt={i.name} className="h-14 w-14 rounded-lg object-cover" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{i.name}</p>
                <p className="text-xs text-muted-foreground">{fa(i.price)} تومان</p>
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" onClick={() => setQty(i.productId, i.variantId, i.quantity - 1)} aria-label={`کاهش تعداد ${i.name}`}>−</Button>
                <span className="w-8 text-center text-sm" aria-live="polite">{fa(i.quantity)}</span>
                <Button size="sm" variant="outline" onClick={() => setQty(i.productId, i.variantId, i.quantity + 1)} aria-label={`افزایش تعداد ${i.name}`}>+</Button>
              </div>
              <Button size="icon" variant="ghost" onClick={() => remove(i.productId, i.variantId)} aria-label="حذف"><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </div>
          ))}
        </CardContent></Card>

        <Card><CardContent className="space-y-3 p-4 text-sm">
          <p className="font-bold">اطلاعات ارسال</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="co-contact-name" className="mb-1 block text-xs text-muted-foreground">نام و نام خانوادگی گیرنده</label>
              <Input id="co-contact-name" autoComplete="name" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
            </div>
            <div>
              <label htmlFor="co-contact-phone" className="mb-1 block text-xs text-muted-foreground">موبایل</label>
              <Input id="co-contact-phone" placeholder="09…" inputMode="numeric" autoComplete="tel" dir="ltr" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
            </div>
            <div>
              <label htmlFor="co-province" className="mb-1 block text-xs text-muted-foreground">استان</label>
              <Input id="co-province" value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value })} />
            </div>
            <div>
              <label htmlFor="co-city" className="mb-1 block text-xs text-muted-foreground">شهر</label>
              <Input id="co-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div>
              <label htmlFor="co-postal" className="mb-1 block text-xs text-muted-foreground">کد پستی (اختیاری)</label>
              <Input id="co-postal" inputMode="numeric" dir="ltr" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
            </div>
            <div>
              <label htmlFor="co-address" className="mb-1 block text-xs text-muted-foreground">نشانی کامل</label>
              <Input id="co-address" autoComplete="street-address" value={form.addressLine} onChange={(e) => setForm({ ...form, addressLine: e.target.value })} />
            </div>
          </div>
          <div>
            <label htmlFor="co-note" className="mb-1 block text-xs text-muted-foreground">یادداشت سفارش (اختیاری)</label>
            <Input id="co-note" value={form.customerNote} onChange={(e) => setForm({ ...form, customerNote: e.target.value })} />
          </div>
          <p className="font-bold pt-1">روش ارسال</p>
          <div className="space-y-2">
            {methods.map((mm) => (
              <label key={mm.code} className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 ${method === mm.code ? "border-teal-600 bg-teal-50/50" : ""}`}>
                <span className="flex items-center gap-2">
                  <input type="radio" name="method" checked={method === mm.code} onChange={() => setMethod(mm.code)} />
                  <span className="text-sm font-medium">{mm.nameFa}</span>
                </span>
                <span className="text-xs">{mm.freeOverToman !== null && itemsTotal >= mm.freeOverToman ? "رایگان" : `${fa(mm.baseCostToman)} تومان`}</span>
              </label>
            ))}
          </div>
        </CardContent></Card>
      </div>

      <div className="md:col-span-2">
        <Card className="sticky top-24"><CardContent className="space-y-3 p-4 text-sm">
          <p className="font-bold">خلاصهٔ سفارش</p>
          <div className="flex justify-between"><span className="text-muted-foreground">جمع کالاها</span><span>{fa(itemsTotal)} تومان</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">ارسال</span><span>{shipping === 0 ? "رایگان" : `${fa(shipping)} تومان`}</span></div>
          <div className="flex justify-between border-t pt-2 text-base font-extrabold"><span>قابل پرداخت</span><span className="text-teal-800">{fa(total)} تومان</span></div>
          {msg && <p className="text-destructive text-xs">{msg}</p>}
          <Button className="w-full bg-teal-700 hover:bg-teal-800" size="lg" disabled={busy || !form.contactName || !form.contactPhone || !form.province || !form.city || !form.addressLine} onClick={submit}>
            {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} ثبت سفارش و پرداخت
          </Button>
          <p className="text-center text-[10px] leading-5 text-muted-foreground">
            پس از ثبت، به درگاه پرداخت هدایت می‌شوید. سفارش تنها با تأیید سمت سرورِ بازگشت درگاه قطعی می‌شود.
          </p>
        </CardContent></Card>
      </div>
    </div>
  );
}
