"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; donorCode: string; nameFa: string; phone: string | null; email: string | null;
  status: string; isAnonymousPublic: boolean; segments: string[];
  lifetimeToman: number; donationCount: number; lastDonationAt: string | null; activeRecurring: number;
}

export function DonorsTable({ canManageSegments }: { canManageSegments: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [segmentId, setSegmentId] = useState("");
  const [segments, setSegments] = useState<Array<{ id: string; nameFa: string; _count: { members: number } }>>([]);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (q.trim()) params.set("q", q.trim());
    if (segmentId) params.set("segmentId", segmentId);
    fetch(`/api/v1/office/donors?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { setRows(j?.data ?? []); setTotal(j?.meta?.total ?? 0); })
      .catch(() => setRows([]));
  }, [page, q, segmentId]);

  useEffect(load, [load]);
  useEffect(() => {
    fetch("/api/v1/office/donor-segments", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setSegments(j?.data ?? []))
      .catch(() => undefined);
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی نام، موبایل یا کد خیر…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          <Select value={segmentId} onValueChange={(v) => { setSegmentId(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-52"><SelectValue placeholder="همه بخش‌ها" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه بخش‌ها</SelectItem>
              {segments.map((s) => <SelectItem key={s.id} value={s.id}>{s.nameFa} ({toFaDigits(s._count.members)})</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">خیری یافت نشد — پرونده خیر با اولین کمک ساخته می‌شود.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="p-3 text-start font-medium">کد</th>
                    <th className="p-3 text-start font-medium">خیر</th>
                    <th className="p-3 text-start font-medium">موبایل</th>
                    <th className="p-3 text-start font-medium">مجموع کمک</th>
                    <th className="p-3 text-start font-medium">تعداد</th>
                    <th className="p-3 text-start font-medium">آخرین کمک</th>
                    <th className="p-3 text-start font-medium">مستمر</th>
                    <th className="p-3 text-start font-medium">بخش‌ها</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="border-b transition-colors hover:bg-muted/30">
                      <td className="p-3">
                        <Link href={`/office/donors/${d.id}`} className="text-primary hover:underline ltr-iso">{d.donorCode}</Link>
                        {d.isAnonymousPublic && <Badge variant="outline" className="ms-1 text-[10px]">ناشناس</Badge>}
                      </td>
                      <td className="p-3 font-medium">{d.nameFa}</td>
                      <td className="p-3 ltr-iso">{d.phone ?? "—"}</td>
                      <td className="p-3 ltr-iso font-bold">{formatMoney(d.lifetimeToman)}</td>
                      <td className="p-3">{toFaDigits(d.donationCount)}</td>
                      <td className="p-3 text-muted-foreground">{d.lastDonationAt ? formatJalali(d.lastDonationAt) : "—"}</td>
                      <td className="p-3">{d.activeRecurring > 0 ? <Badge className="bg-secondary text-secondary-foreground">{toFaDigits(d.activeRecurring)} فعال</Badge> : "—"}</td>
                      <td className="p-3 text-xs">{d.segments.join("، ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</Button>
          <span className="text-sm text-muted-foreground">صفحهٔ {toFaDigits(page)} از {toFaDigits(totalPages)}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>بعدی</Button>
        </div>
      )}
      {canManageSegments && <p className="text-xs text-muted-foreground">مدیریت بخش‌ها از جزئیات هر خیر انجام می‌شود.</p>}
    </div>
  );
}
