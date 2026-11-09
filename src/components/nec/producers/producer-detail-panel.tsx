"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Producer {
  id: string; producerNo: string; status: string; portalEnabled: boolean; skills: string | null;
  bio: string | null; person: { firstName: string; lastName: string; phone: string | null };
  workshop: { nameFa: string } | null;
  products: Array<{ id: string; productNo: string; nameFa: string; sku: string; status: string; priceToman: number }>;
}
interface Statement {
  pending: number; approved: number; payable: number; paid: number; lifetimeEarned: number; adjustments: number;
  entitlements: Array<{ id: string; status: string; amountToman: number; policyVersion: number; order: { orderNo: string }; product: { nameFa: string }; createdAt: string }>;
  payouts: Array<{ id: string; payoutNo: string; amountToman: number; status: string; createdAt: string }>;
}

export function ProducerDetailPanel({ producerId, perms }: { producerId: string; perms: { manage: boolean; entitlementApprove: boolean; payoutCreate: boolean } }) {
  const [producer, setProducer] = useState<Producer | null>(null);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [msg, setMsg] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch(`/api/v1/office/producers/${producerId}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setProducer(j?.data ?? null))
      .catch(() => setProducer(null));
    fetch(`/api/v1/office/revenue/entitlements?producerId=${producerId}&pageSize=50`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setStatement({
        pending: 0, approved: 0, payable: 0, paid: 0, lifetimeEarned: 0, adjustments: 0,
        entitlements: j?.data ?? [], payouts: [],
      }))
      .catch(() => setStatement(null));
    fetch(`/api/v1/office/revenue/payouts?producerId=${producerId}&pageSize=20`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setStatement((s) => s ? { ...s, payouts: j?.data ?? [] } : s))
      .catch(() => undefined);
  }, [producerId]);
  useEffect(load, [load]);

  const enablePortal = async () => {
    setBusy("portal"); setMsg("");
    try {
      const res = await apiFetch<{ portalToken: string }>(`/api/v1/office/producers/${producerId}/portal`, { method: "POST" });
      setToken(res.portalToken);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  const act = async (id: string, to: string) => {
    setBusy(id); setMsg("");
    try {
      await apiFetch(`/api/v1/office/revenue/entitlements/${id}/actions`, { method: "POST", body: { to } });
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  const createPayout = async () => {
    setBusy("payout"); setMsg("");
    try {
      const payable = (statement?.entitlements ?? []).filter((e) => e.status === "payable").map((e) => e.id);
      if (payable.length === 0) { setMsg("درآمد قابل پرداختی برای تسویه نیست."); setBusy(""); return; }
      const res = await apiFetch<{ payoutNo: string }>("/api/v1/office/revenue/payouts", { method: "POST", body: { producerId, entitlementIds: payable } });
      setMsg(`تسویه ${res.payoutNo} ایجاد شد (نیازمند تأیید مدیرعامل).`);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  if (!producer) return <Card><CardContent className="p-8 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">{producer.person.firstName} {producer.person.lastName}</h1>
          <p className="text-sm text-muted-foreground ltr-iso">{producer.producerNo} · {producer.workshop?.nameFa ?? "بدون کارگاه"}</p>
        </div>
        {perms.manage && !producer.portalEnabled && (
          <Button onClick={enablePortal} disabled={busy === "portal"}>
            {busy === "portal" ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} فعال‌سازی پرتال تولیدگر
          </Button>
        )}
        {producer.portalEnabled && <Badge className="bg-state-success/10 text-state-success">پرتال فعال</Badge>}
      </div>

      {token && (
        <Card><CardContent className="space-y-1 p-4">
          <p className="text-sm font-bold">لینک یک‌بارمصرف تنظیم گذرواژه (فقط همین یک بار):</p>
          <code dir="ltr" className="block break-all rounded bg-muted p-2 text-xs">{`/reset-password?token=${token}`}</code>
        </CardContent></Card>
      )}
      {msg && <p className="text-destructive text-sm">{msg}</p>}
      {producer.skills && <p className="text-sm text-muted-foreground">مهارت‌ها: {producer.skills}</p>}

      <div className="grid gap-4 md:grid-cols-5">
        {[
          ["درآمد ثبت‌شده", statement?.entitlements.reduce((s, e) => s + e.amountToman, 0) ?? 0],
          ["قابل پرداخت", statement?.entitlements.filter((e) => e.status === "payable").reduce((s, e) => s + e.amountToman, 0) ?? 0],
          ["در انتظار تأیید", statement?.entitlements.filter((e) => e.status === "pending").reduce((s, e) => s + e.amountToman, 0) ?? 0],
          ["تسویه‌شده", statement?.payouts.filter((p) => p.status === "paid").reduce((s, p) => s + p.amountToman, 0) ?? 0],
          ["محصولات", producer.products.length],
        ].map(([label, value]) => (
          <Card key={label as string}><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{label as string}</p>
            <p className="text-lg font-extrabold">{typeof value === "number" && label !== "محصولات" ? formatMoney(value) : toFaDigits(value as number)}</p>
          </CardContent></Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardContent className="p-0">
          <p className="border-b p-3 text-sm font-bold">درآمدهای فروش (دفتر کل غیرقابل تغییر)</p>
          <table className="w-full text-[13px]">
            <tbody>
              {(statement?.entitlements ?? []).map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="p-3 text-xs ltr-iso">{e.order.orderNo}</td>
                  <td className="p-3">{e.product.nameFa}</td>
                  <td className="p-3">{formatMoney(e.amountToman)}</td>
                  <td className="p-3"><StatusBadge family="entitlement" value={e.status} /></td>
                  <td className="p-3">
                    {perms.entitlementApprove && e.status === "pending" && (
                      <Button size="sm" variant="outline" disabled={busy === e.id} onClick={() => act(e.id, "approved")}>تأیید</Button>
                    )}
                    {perms.entitlementApprove && e.status === "approved" && (
                      <Button size="sm" variant="outline" disabled={busy === e.id} onClick={() => act(e.id, "payable")}>قابل پرداخت</Button>
                    )}
                  </td>
                </tr>
              ))}
              {(statement?.entitlements ?? []).length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground text-sm">درآمدی ثبت نشده است.</td></tr>}
            </tbody>
          </table>
          {perms.payoutCreate && (statement?.entitlements ?? []).some((e) => e.status === "payable") && (
            <div className="border-t p-3"><Button size="sm" onClick={createPayout} disabled={busy === "payout"}>ایجاد تسویه برای درآمدهای قابل پرداخت</Button></div>
          )}
        </CardContent></Card>

        <Card><CardContent className="p-0">
          <p className="border-b p-3 text-sm font-bold">تاریخچهٔ تسویه‌ها</p>
          <table className="w-full text-[13px]">
            <tbody>
              {(statement?.payouts ?? []).map((p) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="p-3 ltr-iso text-xs">{p.payoutNo}</td>
                  <td className="p-3">{formatMoney(p.amountToman)}</td>
                  <td className="p-3"><StatusBadge family="payout" value={p.status} /></td>
                  <td className="p-3 text-xs text-muted-foreground">{formatJalali(p.createdAt)}</td>
                </tr>
              ))}
              {(statement?.payouts ?? []).length === 0 && <tr><td colSpan={4} className="p-6 text-center text-muted-foreground text-sm">تسویه‌ای ثبت نشده است.</td></tr>}
            </tbody>
          </table>
        </CardContent></Card>
      </div>
    </div>
  );
}
