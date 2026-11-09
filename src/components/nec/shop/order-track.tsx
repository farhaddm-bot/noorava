"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { fa } from "./format";

interface TrackedOrder {
  orderNo: string; status: string; totalToman: number; createdAt: string; paidAt: string | null;
  items: Array<{ nameSnapshot: string; quantity: number; unitPriceToman: number }>;
  history: Array<{ toStatus: string; note: string | null; createdAt: string }>;
  shipments: Array<{ trackingNumber: string | null; status: string }>;
}

const STATUS_FA: Record<string, string> = {
  pending_payment: "در انتظار پرداخت", paid: "پرداخت‌شده", processing: "در حال پردازش",
  preparing: "در حال آماده‌سازی", ready_to_ship: "آمادهٔ ارسال", shipped: "ارسال‌شده",
  delivered: "تحویل‌شده", completed: "تکمیل‌شده", cancelled: "لغوشده",
  return_requested: "درخواست مرجوعی", returned: "مرجوع‌شده", refunded: "بازگشت وجه",
};

export function OrderTrackClient({ orderNo }: { orderNo: string }) {
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const track = async () => {
    setBusy(true); setErr("");
    try {
      const res = await fetch(`/api/v1/shop/track?orderNo=${encodeURIComponent(orderNo)}&phone=${encodeURIComponent(phone)}`, { cache: "no-store" });
      const j = await res.json();
      if (!j.ok) throw new Error(j?.error?.userMessage ?? "یافت نشد");
      setOrder(j.data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "خطا");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 space-y-4">
      {!order ? (
        <Card><CardContent className="flex gap-2 p-4">
          <Input placeholder="موبایل ثبت‌شده در سفارش (09…)" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button className="bg-teal-700 hover:bg-teal-800" disabled={busy || phone.length < 10} onClick={track}>پیگیری</Button>
        </CardContent></Card>
      ) : (
        <>
          <Card><CardContent className="space-y-2 p-4 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">وضعیت</span><span className="font-bold">{STATUS_FA[order.status] ?? order.status}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">مبلغ</span><span>{fa(order.totalToman)} تومان</span></div>
            {order.shipments[0]?.trackingNumber && (
              <div className="flex justify-between"><span className="text-muted-foreground">کد رهگیری پستی</span><span className="ltr-iso font-bold">{order.shipments[0].trackingNumber}</span></div>
            )}
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="mb-2 text-sm font-bold">اقلام</p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {order.items.map((i) => <li key={i.nameSnapshot} className="flex justify-between"><span>{i.nameSnapshot} × {fa(i.quantity)}</span><span>{fa(i.unitPriceToman * i.quantity)} تومان</span></li>)}
            </ul>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="mb-2 text-sm font-bold">رخدادها</p>
            <ol className="space-y-1 text-xs text-muted-foreground">
              {order.history.map((h, idx) => <li key={idx}>• {STATUS_FA[h.toStatus] ?? h.toStatus} {h.note ? `— ${h.note}` : ""}</li>)}
            </ol>
          </CardContent></Card>
        </>
      )}
      {err && <p className="text-center text-destructive text-sm">{err}</p>}
    </div>
  );
}
