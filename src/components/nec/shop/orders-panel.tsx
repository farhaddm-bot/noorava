"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; orderNo: string; status: string; contactName: string; contactPhone: string;
  totalToman: number; itemsTotalToman: number; createdAt: string; paidAt: string | null;
  _count: { items: number };
  shipments: Array<{ trackingNumber: string | null; status: string }>;
}

export function OrdersPanel({ canManage, canCancel }: { canManage: boolean; canCancel: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: "1", pageSize: "50" });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    fetch(`/api/v1/office/orders?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setRows(j?.data ?? []))
      .catch(() => setRows([]));
  }, [q, status]);
  useEffect(load, [load]);

  void canManage; void canCancel;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی سفارش، خریدار یا تلفن…" value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-44"><SelectValue placeholder="همه وضعیت‌ها" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="pending_payment">در انتظار پرداخت</SelectItem>
              <SelectItem value="paid">پرداخت‌شده</SelectItem>
              <SelectItem value="processing">در حال پردازش</SelectItem>
              <SelectItem value="preparing">در حال آماده‌سازی</SelectItem>
              <SelectItem value="ready_to_ship">آمادهٔ ارسال</SelectItem>
              <SelectItem value="shipped">ارسال‌شده</SelectItem>
              <SelectItem value="delivered">تحویل‌شده</SelectItem>
              <SelectItem value="completed">تکمیل‌شده</SelectItem>
              <SelectItem value="cancelled">لغوشده</SelectItem>
              <SelectItem value="return_requested">درخواست مرجوعی</SelectItem>
              <SelectItem value="returned">مرجوع‌شده</SelectItem>
              <SelectItem value="refunded">بازگشت وجه</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card><CardContent className="p-0">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b bg-muted/40 text-muted-foreground">
            <th className="p-3 text-start">کد</th><th className="p-3 text-start">خریدار</th>
            <th className="p-3 text-start">اقلام</th><th className="p-3 text-start">مبلغ</th>
            <th className="p-3 text-start">وضعیت</th><th className="p-3 text-start">ارسال</th>
            <th className="p-3 text-start">تاریخ</th>
          </tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="p-3 ltr-iso"><Link className="text-primary hover:underline" href={`/office/orders/${r.id}`}>{r.orderNo}</Link></td>
                <td className="p-3">{r.contactName}<span className="ms-1 ltr-iso text-xs text-muted-foreground">{r.contactPhone}</span></td>
                <td className="p-3">{toFaDigits(r._count.items)}</td>
                <td className="p-3">{formatMoney(r.totalToman)}</td>
                <td className="p-3"><StatusBadge family="order" value={r.status} /></td>
                <td className="p-3 text-xs ltr-iso">{r.shipments[0]?.trackingNumber ?? "—"}</td>
                <td className="p-3 text-xs">{formatJalali(r.createdAt)}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">سفارشی یافت نشد.</td></tr>}
            {!rows && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">در حال بارگذاری…</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}
