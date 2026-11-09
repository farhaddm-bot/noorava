"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Dashboard {
  totalOrders: number; pendingOrders: number; salesToman: number;
  bestSellers: Array<{ name: string; qty: number; revenue: number }>;
  lowStock: Array<{ id: string; sku: string; nameFa: string; reorderPoint: number; onHand: number }>;
  productionBacklog: number; producerEarningsToman: number; pendingEarningsToman: number;
  pendingPayoutsToman: number; pendingPayoutsCount: number; openReturns: number;
}

export function StoreDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  useEffect(() => {
    fetch("/api/v1/office/store/dashboard", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setData(j?.data ?? null)).catch(() => setData(null));
  }, []);

  if (!data) return <Card><CardContent className="p-8 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-4">
        {[
          ["کل سفارش‌ها", toFaDigits(data.totalOrders), ""],
          ["سفارش در انتظار پردازش", toFaDigits(data.pendingOrders), "bg-state-warning/5"],
          ["فروش (پرداخت‌شده)", formatMoney(data.salesToman), ""],
          ["درخواست مرجوعی باز", toFaDigits(data.openReturns), data.openReturns > 0 ? "bg-state-warning/5" : ""],
        ].map(([l, v, cls]) => (
          <Card key={l as string} className={cls as string}><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{l as string}</p>
            <p className="text-xl font-extrabold">{v as string}</p>
          </CardContent></Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardContent className="p-0">
          <p className="border-b p-3 text-sm font-bold">پرفروش‌ترین محصولات</p>
          <table className="w-full text-[13px]">
            <tbody>
              {data.bestSellers.map((b) => (
                <tr key={b.name} className="border-b last:border-0">
                  <td className="p-3">{b.name}</td>
                  <td className="p-3 text-xs">{toFaDigits(b.qty)} فروش</td>
                  <td className="p-3 text-xs">{formatMoney(b.revenue)}</td>
                </tr>
              ))}
              {data.bestSellers.length === 0 && <tr><td className="p-6 text-center text-muted-foreground text-sm">فروشی ثبت نشده است.</td></tr>}
            </tbody>
          </table>
        </CardContent></Card>

        <Card><CardContent className="p-0">
          <p className="border-b p-3 text-sm font-bold">کالاهای کم‌موجودی</p>
          <table className="w-full text-[13px]">
            <tbody>
              {data.lowStock.map((l) => (
                <tr key={l.id} className="border-b last:border-0">
                  <td className="p-3">{l.nameFa} <span className="ltr-iso text-xs text-muted-foreground">{l.sku}</span></td>
                  <td className="p-3 text-xs">{toFaDigits(l.onHand)} / نقطه سفارش {toFaDigits(l.reorderPoint)}</td>
                </tr>
              ))}
              {data.lowStock.length === 0 && <tr><td className="p-6 text-center text-muted-foreground text-sm">همه اقلام بالای نقطه سفارش هستند.</td></tr>}
            </tbody>
          </table>
        </CardContent></Card>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">مانده تولید (تکالیف باز)</p><p className="text-xl font-extrabold">{toFaDigits(data.productionBacklog)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">کل درآمد ثبت‌شدهٔ تولیدگران</p><p className="text-lg font-extrabold">{formatMoney(data.producerEarningsToman)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">درآمد در انتظار اقدام</p><p className="text-lg font-extrabold">{formatMoney(data.pendingEarningsToman)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">تسویه‌های در جریان</p><p className="text-lg font-extrabold">{formatMoney(data.pendingPayoutsToman)} <span className="text-xs font-normal text-muted-foreground">({toFaDigits(data.pendingPayoutsCount)})</span></p></CardContent></Card>
      </div>
    </div>
  );
}
