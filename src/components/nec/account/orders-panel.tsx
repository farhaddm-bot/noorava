"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; orderNo: string; status: string; totalToman: number; createdAt: string;
  items: Array<{ nameSnapshot: string; quantity: number }>;
  shipments: Array<{ trackingNumber: string | null; status: string }>;
}

export function AccountOrdersPanel() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    fetch("/api/v1/public/me/orders", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setRows(j?.data ?? []))
      .catch(() => setRows([]));
  }, []);

  return (
    <Card><CardContent className="p-0">
      <table className="w-full text-[13px]">
        <thead><tr className="border-b bg-muted/40 text-muted-foreground">
          <th className="p-3 text-start">کد</th><th className="p-3 text-start">اقلام</th>
          <th className="p-3 text-start">مبلغ</th><th className="p-3 text-start">وضعیت</th>
          <th className="p-3 text-start">رهگیری</th><th className="p-3 text-start">تاریخ</th>
        </tr></thead>
        <tbody>
          {(rows ?? []).map((r) => (
            <tr key={r.id} className="border-b last:border-0">
              <td className="p-3 ltr-iso text-xs">{r.orderNo}</td>
              <td className="p-3 text-xs">{r.items.map((i) => `${i.nameSnapshot} × ${toFaDigits(i.quantity)}`).join("، ").slice(0, 60)}</td>
              <td className="p-3">{formatMoney(r.totalToman)}</td>
              <td className="p-3"><StatusBadge family="order" value={r.status} /></td>
              <td className="p-3 ltr-iso text-xs">{r.shipments[0]?.trackingNumber ?? "—"}</td>
              <td className="p-3 text-xs">{formatJalali(r.createdAt)}</td>
            </tr>
          ))}
          {rows && rows.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">هنوز سفارشی ثبت نکرده‌اید.</td></tr>}
          {!rows && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">در حال بارگذاری…</td></tr>}
        </tbody>
      </table>
    </CardContent></Card>
  );
}
