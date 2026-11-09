"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { formatJalali } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Shipment {
  id: string; shipmentNo: string; trackingNumber: string | null; status: string; shippedAt: string | null; deliveredAt: string | null;
  order: { orderNo: string; contactName: string; status: string };
  method: { nameFa: string; provider: string };
}
interface Return {
  id: string; returnNo: string; status: string; reason: string; refundAmountToman: number; createdAt: string;
  order: { orderNo: string; contactName: string; status: string };
}

export function ShipmentsPanel({ canReturn }: { canReturn: boolean }) {
  const [shipments, setShipments] = useState<Shipment[] | null>(null);
  const [returns, setReturns] = useState<Return[] | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch("/api/v1/office/shipments?pageSize=50", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setShipments(j?.data ?? [])).catch(() => setShipments([]));
    fetch("/api/v1/office/returns?pageSize=50", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setReturns(j?.data ?? [])).catch(() => setReturns([]));
  }, []);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, key: string) => {
    setBusy(key); setMsg("");
    try { await fn(); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  return (
    <Tabs defaultValue="shipments">
      <TabsList>
        <TabsTrigger value="shipments">مرسوله‌ها</TabsTrigger>
        <TabsTrigger value="returns">درخواست‌های مرجوعی</TabsTrigger>
      </TabsList>
      {msg && <p className="mt-2 text-destructive text-sm">{msg}</p>}

      <TabsContent value="shipments">
        <Card><CardContent className="p-0">
          <table className="w-full text-[13px]">
            <thead><tr className="border-b bg-muted/40 text-muted-foreground">
              <th className="p-3 text-start">کد مرسوله</th><th className="p-3 text-start">سفارش</th>
              <th className="p-3 text-start">کد رهگیری</th><th className="p-3 text-start">روش</th>
              <th className="p-3 text-start">وضعیت</th><th className="p-3 text-start">اقدام</th>
            </tr></thead>
            <tbody>
              {(shipments ?? []).map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="p-3 ltr-iso text-xs">{s.shipmentNo}</td>
                  <td className="p-3 text-xs ltr-iso"><Link className="text-primary hover:underline" href={`/office/orders/${s.order.orderNo}`}>{s.order.orderNo}</Link></td>
                  <td className="p-3 ltr-iso text-xs">{s.trackingNumber ?? "—"}</td>
                  <td className="p-3 text-xs">{s.method.nameFa}</td>
                  <td className="p-3"><StatusBadge family="shipment" value={s.status} /></td>
                  <td className="p-3">
                    {s.status === "label_printed" && (
                      <Button size="sm" variant="outline" disabled={busy === s.id} onClick={() => act(() => apiFetch(`/api/v1/office/shipments/${s.id}/actions`, { method: "POST", body: { to: "in_transit" } }), s.id)}>در مسیر</Button>
                    )}
                    {s.status === "in_transit" && (
                      <Button size="sm" variant="outline" disabled={busy === s.id} onClick={() => act(() => apiFetch(`/api/v1/office/shipments/${s.id}/actions`, { method: "POST", body: { to: "delivered" } }), s.id)}>تحویل</Button>
                    )}
                  </td>
                </tr>
              ))}
              {shipments && shipments.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">مرسوله‌ای ثبت نشده است.</td></tr>}
            </tbody>
          </table>
        </CardContent></Card>
      </TabsContent>

      <TabsContent value="returns">
        <Card><CardContent className="p-0">
          <table className="w-full text-[13px]">
            <thead><tr className="border-b bg-muted/40 text-muted-foreground">
              <th className="p-3 text-start">کد مرجوعی</th><th className="p-3 text-start">سفارش</th>
              <th className="p-3 text-start">دلیل</th><th className="p-3 text-start">مبلغ</th>
              <th className="p-3 text-start">وضعیت</th><th className="p-3 text-start">اقدام</th>
            </tr></thead>
            <tbody>
              {(returns ?? []).map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="p-3 ltr-iso text-xs">{r.returnNo}</td>
                  <td className="p-3 text-xs ltr-iso">{r.order.orderNo}</td>
                  <td className="p-3 max-w-40 truncate text-xs">{r.reason}</td>
                  <td className="p-3 text-xs">{formatMoney(r.refundAmountToman)}</td>
                  <td className="p-3"><StatusBadge family="shopreturn" value={r.status} /></td>
                  <td className="p-3 space-x-1 rtl:space-x-reverse">
                    {canReturn && r.status === "requested" && (
                      <>
                        <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "approve" } }), r.id)}>تأیید</Button>
                        <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "reject", note: "رد درخواست" } }), r.id)}>رد</Button>
                      </>
                    )}
                    {canReturn && r.status === "approved" && (
                      <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "receive" } }), r.id)}>دریافت کالا</Button>
                    )}
                    {canReturn && r.status === "received" && (
                      <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(() => apiFetch(`/api/v1/office/returns/${r.id}/actions`, { method: "POST", body: { action: "refund" } }), r.id)}>برگشت وجه</Button>
                    )}
                  </td>
                </tr>
              ))}
              {returns && returns.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">درخواست مرجوعی ثبت نشده است.</td></tr>}
            </tbody>
          </table>
        </CardContent></Card>
      </TabsContent>
    </Tabs>
  );
}
