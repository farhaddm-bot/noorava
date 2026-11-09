"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Item { id: string; nameSnapshot: string; skuSnapshot: string; unitPriceToman: number; quantity: number; lineTotalToman: number; fulfillStatus: string; returnedQty: number }
interface Order {
  id: string; orderNo: string; status: string; contactName: string; contactPhone: string;
  province: string; city: string; addressLine: string; postalCode: string | null;
  itemsTotalToman: number; shippingCostToman: number; totalToman: number; customerNote: string | null;
  paidAt: string | null; createdAt: string;
  items: Item[];
  history: Array<{ id: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string; actorUserId: string | null }>;
  invoice: { invoiceNo: string; issuedAt: string } | null;
  shipments: Array<{ id: string; shipmentNo: string; trackingNumber: string | null; status: string; method: { nameFa: string } }>;
  returns: Array<{ id: string; returnNo: string; status: string; reason: string; refundAmountToman: number }>;
  entitlements: Array<{ id: string; status: string; amountToman: number; producer: { person: { firstName: string; lastName: string } } }>;
  person: { firstName: string; lastName: string; phone: string } | null;
}

export function OrderDetailPanel({ orderId, perms }: { orderId: string; perms: { manage: boolean; cancel: boolean; shipment: boolean; returnManage: boolean } }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch(`/api/v1/office/orders/${orderId}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setOrder(j?.data ?? null))
      .catch(() => setOrder(null));
  }, [orderId]);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, key: string) => {
    setBusy(key); setMsg("");
    try { await fn(); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  if (!order) return <Card><CardContent className="p-8 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold ltr-iso">{order.orderNo}</h1>
            <StatusBadge family="order" value={order.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {order.contactName} · <span className="ltr-iso">{order.contactPhone}</span> · {order.province}، {order.city}، {order.addressLine}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {perms.shipment && ["paid", "processing", "preparing", "ready_to_ship"].includes(order.status) && !order.shipments.length && (
            <Button size="sm" disabled={busy === "ship"} onClick={() => act(() => apiFetch("/api/v1/office/shipments", { method: "POST", body: { orderId } }), "ship")}>
              {busy === "ship" ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} صدور مرسوله
            </Button>
          )}
          {perms.shipment && order.shipments[0] && order.shipments[0].status === "label_printed" && (
            <Button size="sm" disabled={busy === "transit"} onClick={() => act(() => apiFetch(`/api/v1/office/shipments/${order.shipments[0].id}/actions`, { method: "POST", body: { to: "in_transit" } }), "transit")}>به‌روزرسانی: در مسیر</Button>
          )}
          {perms.shipment && order.shipments[0] && order.shipments[0].status === "in_transit" && (
            <Button size="sm" disabled={busy === "dlv"} onClick={() => act(() => apiFetch(`/api/v1/office/shipments/${order.shipments[0].id}/actions`, { method: "POST", body: { to: "delivered" } }), "dlv")}>تحویل شد</Button>
          )}
          {perms.manage && ["paid", "processing", "preparing"].includes(order.status) && (
            <Select value="" onValueChange={(to) => act(() => apiFetch(`/api/v1/office/orders/${orderId}/actions`, { method: "POST", body: { to } }), "st")}>
              <SelectTrigger className="w-40"><SelectValue placeholder="تغییر وضعیت…" /></SelectTrigger>
              <SelectContent>
                {["processing", "preparing", "ready_to_ship", "cancelled"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {perms.cancel && ["pending_payment"].includes(order.status) && (
            <Button size="sm" variant="destructive" disabled={busy === "cx"} onClick={() => act(() => apiFetch(`/api/v1/office/orders/${orderId}/actions`, { method: "POST", body: { to: "cancelled", note: "لغو توسط دفتر" } }), "cx")}>لغو سفارش</Button>
          )}
        </div>
      </div>

      {msg && <p className="text-destructive text-sm">{msg}</p>}

      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">جمع اقلام</p><p className="text-lg font-extrabold">{formatMoney(order.itemsTotalToman)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">هزینه ارسال</p><p className="text-lg font-extrabold">{formatMoney(order.shippingCostToman)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">مبلغ کل</p><p className="text-lg font-extrabold text-primary">{formatMoney(order.totalToman)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">پرداخت</p><p className="text-sm font-bold">{order.paidAt ? formatJalali(order.paidAt) : "پرداخت نشده"}</p>{order.invoice && <p className="ltr-iso text-xs text-muted-foreground">{order.invoice.invoiceNo}</p>}</CardContent></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardContent className="p-0">
          <p className="border-b p-3 text-sm font-bold">اقلام سفارش</p>
          <table className="w-full text-[13px]">
            <thead><tr className="border-b bg-muted/40 text-muted-foreground">
              <th className="p-3 text-start">کالا</th><th className="p-3 text-start">تعداد</th>
              <th className="p-3 text-start">قیمت واحد</th><th className="p-3 text-start">جمع</th>
              <th className="p-3 text-start">مرجوع</th>
            </tr></thead>
            <tbody>
              {order.items.map((i) => (
                <tr key={i.id} className="border-b last:border-0">
                  <td className="p-3">{i.nameSnapshot}<span className="ms-1 ltr-iso text-xs text-muted-foreground">{i.skuSnapshot}</span></td>
                  <td className="p-3">{toFaDigits(i.quantity)}</td>
                  <td className="p-3 ltr-iso text-xs">{formatMoney(i.unitPriceToman)}</td>
                  <td className="p-3 ltr-iso text-xs">{formatMoney(i.lineTotalToman)}</td>
                  <td className="p-3 text-xs">{i.returnedQty > 0 ? `${toFaDigits(i.returnedQty)} مرجوع` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>

        <div className="space-y-4">
          <Card><CardContent className="p-4">
            <p className="mb-2 text-sm font-bold">تاریخچه وضعیت</p>
            <ol className="space-y-2 text-xs">
              {order.history.map((h) => (
                <li key={h.id} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 rounded-full bg-primary" />
                  <div>
                    <StatusBadge family="order" value={h.toStatus} />
                    <p className="mt-1 text-muted-foreground">{h.note ?? ""} · {formatJalali(h.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </CardContent></Card>

          {order.shipments.length > 0 && (
            <Card><CardContent className="p-4">
              <p className="mb-2 text-sm font-bold">مرسوله</p>
              {order.shipments.map((s) => (
                <div key={s.id} className="text-xs">
                  <p className="ltr-iso">{s.shipmentNo} · {s.trackingNumber}</p>
                  <p className="text-muted-foreground">{s.method.nameFa}</p>
                  <StatusBadge family="shipment" value={s.status} />
                </div>
              ))}
            </CardContent></Card>
          )}

          {order.returns.length > 0 && perms.returnManage && (
            <Card><CardContent className="p-4">
              <p className="mb-2 text-sm font-bold">مرجوعی‌ها</p>
              {order.returns.map((r) => (
                <div key={r.id} className="space-y-1 text-xs">
                  <p className="ltr-iso">{r.returnNo} · {formatMoney(r.refundAmountToman)}</p>
                  <StatusBadge family="shopreturn" value={r.status} />
                  {r.status === "requested" && (
                    <div className="flex gap-1 pt-1">
                      <Button size="sm" variant="outline" disabled={busy === `r-${r.id}`} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "approve" } }), `r-${r.id}`)}>تأیید</Button>
                      <Button size="sm" variant="ghost" disabled={busy === `r-${r.id}`} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "reject", note: "رد شده" } }), `r-${r.id}`)}>رد</Button>
                    </div>
                  )}
                  {r.status === "approved" && (
                    <Button size="sm" variant="outline" disabled={busy === `r-${r.id}`} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "receive" } }), `r-${r.id}`)}>دریافت کالا</Button>
                  )}
                  {r.status === "received" && (
                    <Button size="sm" variant="outline" disabled={busy === `r-${r.id}`} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "refund" } }), `r-${r.id}`)}>برگشت وجه</Button>
                  )}
                </div>
              ))}
            </CardContent></Card>
          )}

          {order.entitlements.length > 0 && (
            <Card><CardContent className="p-4">
              <p className="mb-2 text-sm font-bold">سهم تولیدگران</p>
              {order.entitlements.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs">
                  <span>{e.producer.person.firstName} {e.producer.person.lastName}</span>
                  <span className="flex items-center gap-1">{formatMoney(e.amountToman)} <StatusBadge family="entitlement" value={e.status} /></span>
                </div>
              ))}
            </CardContent></Card>
          )}
        </div>
      </div>
    </div>
  );
}
