"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Search } from "lucide-react";
import { toFaDigits } from "@/lib/jalali";

interface Row {
  id: string; producerNo: string; status: string; portalEnabled: boolean; skills: string | null;
  person: { firstName: string; lastName: string; phone: string | null };
  workshop: { nameFa: string } | null;
  _count: { products: number; tasks: number };
}

export function ProducersPanel({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: "1", pageSize: "50" });
    if (q.trim()) params.set("q", q.trim());
    fetch(`/api/v1/office/producers?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setRows(j?.data ?? []))
      .catch(() => setRows([]));
  }, [q]);
  useEffect(load, [load]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی تولیدگر…" value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" />
          </div>
          {canManage && <Badge variant="outline" className="text-xs">ایجاد تولیدگر از دفتر اشخاص (شخص + نقش)</Badge>}
        </CardContent>
      </Card>
      <Card><CardContent className="p-0">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b bg-muted/40 text-muted-foreground">
            <th className="p-3 text-start">کد</th><th className="p-3 text-start">نام</th>
            <th className="p-3 text-start">مهارت‌ها</th><th className="p-3 text-start">کارگاه</th>
            <th className="p-3 text-start">محصولات</th><th className="p-3 text-start">پرتال</th>
            <th className="p-3 text-start">وضعیت</th>
          </tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="p-3 ltr-iso"><Link className="text-primary hover:underline" href={`/office/producers/${r.id}`}>{r.producerNo}</Link></td>
                <td className="p-3 font-medium">{r.person.firstName} {r.person.lastName}</td>
                <td className="p-3 max-w-40 truncate text-xs text-muted-foreground">{r.skills ?? "—"}</td>
                <td className="p-3 text-xs">{r.workshop?.nameFa ?? "—"}</td>
                <td className="p-3">{toFaDigits(r._count.products)}</td>
                <td className="p-3">{r.portalEnabled ? <Badge className="bg-state-success/10 text-state-success">فعال</Badge> : <Badge variant="outline">غیرفعال</Badge>}</td>
                <td className="p-3 text-xs">{r.status === "active" ? "فعال" : r.status === "suspended" ? "معلق" : "غیرفعال"}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">تولیدگری یافت نشد.</td></tr>}
            {!rows && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">در حال بارگذاری…</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}
