"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Task {
  id: string; taskNo: string; quantity: number; completedQty: number; status: string; progressPercent: number;
  instructions: string | null; dueOn: string | null;
  workOrder: { workOrderNo: string; titleFa: string };
  product: { nameFa: string; sku: string } | null;
}
interface Payload {
  producers: Array<{ id: string; producerNo: string; person: { firstName: string; lastName: string }; workshop: { nameFa: string } | null }>;
  tasks: Task[];
  products: Array<{ id: string; productNo: string; nameFa: string; sku: string; status: string; priceToman: number; imagesJson: string | null }>;
  entitlements: Array<{ id: string; status: string; amountToman: number; order: { orderNo: string }; product: { nameFa: string }; createdAt: string }>;
  payouts: Array<{ id: string; payoutNo: string; amountToman: number; status: string; createdAt: string }>;
  ledger: Array<{ id: string; entryType: string; amountToman: number; description: string | null; createdAt: string }>;
  balances: { pending: number; approved: number; payable: number; paid: number; lifetimeEarned: number; currentBalance: number };
}

export function ProducerPortalPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch("/api/v1/public/me/producer", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (j.ok) setData(j.data); else setErr(j?.error?.userMessage ?? "دسترسی ندارید"); })
      .catch(() => setErr("خطا در بارگذاری"));
  }, []);
  useEffect(load, [load]);

  const act = async (taskId: string, action: string, extra?: Record<string, unknown>) => {
    setBusy(taskId); setMsg("");
    try {
      await apiFetch(`/api/v1/public/me/producer/tasks/${taskId}/actions`, { method: "POST", body: { action, ...extra } });
      setMsg("ثبت شد.");
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  if (err) return <Card><CardContent className="p-8 text-center text-muted-foreground">{err}</CardContent></Card>;
  if (!data) return <Card><CardContent className="p-8 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>;

  const producer = data.producers[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-bold">{producer.person.firstName} {producer.person.lastName}</span>
        <span className="ltr-iso text-xs text-muted-foreground">{producer.producerNo}</span>
        {producer.workshop && <span className="text-xs text-muted-foreground">· {producer.workshop.nameFa}</span>}
      </div>
      {msg && <p className="text-sm text-state-success">{msg}</p>}

      <div className="grid gap-4 md:grid-cols-5">
        {[["مانده فعلی", data.balances.currentBalance], ["در انتظار تأیید", data.balances.pending], ["تأییدشده", data.balances.approved], ["قابل پرداخت", data.balances.payable], ["دریافت‌شده", data.balances.paid]].map(([l, v]) => (
          <Card key={l as string}><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{l as string}</p>
            <p className="text-base font-extrabold">{formatMoney(v as number)}</p>
          </CardContent></Card>
        ))}
      </div>

      <Tabs defaultValue="tasks">
        <TabsList>
          <TabsTrigger value="tasks">تکالیف تولید</TabsTrigger>
          <TabsTrigger value="products">محصولات من</TabsTrigger>
          <TabsTrigger value="earnings">درآمدها</TabsTrigger>
          <TabsTrigger value="ledger">دفتر کل</TabsTrigger>
        </TabsList>

        <TabsContent value="tasks" className="space-y-3">
          {data.tasks.map((t) => (
            <Card key={t.id}><CardContent className="space-y-2 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold">{t.product?.nameFa ?? t.workOrder.titleFa}</p>
                  <p className="ltr-iso text-xs text-muted-foreground">{t.taskNo} · تعداد {toFaDigits(t.quantity)}{t.dueOn ? ` · مهلت ${formatJalali(t.dueOn)}` : ""}</p>
                </div>
                <StatusBadge family="ptask" value={t.status} />
              </div>
              {t.instructions && <p className="rounded-lg bg-muted p-2 text-xs leading-6">{t.instructions}</p>}
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${t.progressPercent}%` }} /></div>
                <span className="text-xs">{toFaDigits(t.progressPercent)}٪</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.status === "assigned" && <Button size="sm" disabled={busy === t.id} onClick={() => act(t.id, "start")}>شروع کار</Button>}
                {(t.status === "in_progress" || t.status === "rejected") && (
                  <>
                    <Input className="w-28" placeholder="درصد پیشرفت" inputMode="numeric" onKeyDown={(e) => {
                      if (e.key === "Enter") act(t.id, "progress", { progressPercent: Number((e.target as HTMLInputElement).value) });
                    }} />
                    <Button size="sm" variant="outline" disabled={busy === t.id} onClick={() => {
                      const v = prompt("درصد پیشرفت (۰ تا ۱۰۰):", String(t.progressPercent));
                      if (v !== null) act(t.id, "progress", { progressPercent: Number(v) });
                    }}>ثبت پیشرفت</Button>
                    <Button size="sm" disabled={busy === t.id} onClick={() => {
                      const v = prompt("تعداد تولیدشده:", String(t.completedQty || t.quantity));
                      if (v !== null) act(t.id, "submit", { completedQty: Number(v) });
                    }}>ارسال برای بررسی</Button>
                  </>
                )}
                {t.status === "submitted" && <p className="text-xs text-muted-foreground">در انتظار بررسی دفتر…</p>}
              </div>
            </CardContent></Card>
          ))}
          {data.tasks.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">تکلیفی برای شما ثبت نشده است.</CardContent></Card>}
        </TabsContent>

        <TabsContent value="products">
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">محصول</th><th className="p-3 text-start">قیمت فروش</th><th className="p-3 text-start">وضعیت</th>
              </tr></thead>
              <tbody>
                {data.products.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="p-3">{p.nameFa}</td>
                    <td className="p-3">{formatMoney(p.priceToman)}</td>
                    <td className="p-3"><StatusBadge family="product" value={p.status} /></td>
                  </tr>
                ))}
                {data.products.length === 0 && <tr><td colSpan={3} className="p-8 text-center text-muted-foreground">محصولی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="earnings">
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">سفارش</th><th className="p-3 text-start">محصول</th>
                <th className="p-3 text-start">سهم شما</th><th className="p-3 text-start">وضعیت</th>
                <th className="p-3 text-start">تاریخ</th>
              </tr></thead>
              <tbody>
                {data.entitlements.map((e) => (
                  <tr key={e.id} className="border-b last:border-0">
                    <td className="p-3 ltr-iso text-xs">{e.order.orderNo}</td>
                    <td className="p-3 text-xs">{e.product.nameFa}</td>
                    <td className="p-3">{formatMoney(e.amountToman)}</td>
                    <td className="p-3"><StatusBadge family="entitlement" value={e.status} /></td>
                    <td className="p-3 text-xs">{formatJalali(e.createdAt)}</td>
                  </tr>
                ))}
                {data.entitlements.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">درآمدی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        </TabsContent>

        <TabsContent value="ledger">
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">تاریخ</th><th className="p-3 text-start">نوع</th>
                <th className="p-3 text-start">مبلغ</th><th className="p-3 text-start">شرح</th>
              </tr></thead>
              <tbody>
                {data.ledger.map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="p-3 text-xs">{formatJalali(l.createdAt)}</td>
                    <td className="p-3 text-xs">{l.entryType === "earning" ? "درآمد" : l.entryType === "payout" ? "تسویه" : l.entryType === "reversal" ? "ابطال" : "تعدیل"}</td>
                    <td className={`p-3 ltr-iso ${l.amountToman >= 0 ? "text-state-success" : "text-destructive"}`}>{formatMoney(l.amountToman)}</td>
                    <td className="p-3 text-xs text-muted-foreground">{l.description ?? "—"}</td>
                  </tr>
                ))}
                {data.ledger.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">گردشی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
