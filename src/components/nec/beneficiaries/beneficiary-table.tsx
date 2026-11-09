"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Plus, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface Row {
  id: string;
  beneficiaryCode: string;
  status: string;
  statusFa: string;
  name: string;
  phone: string | null;
  nationalId: string | null;
  householdNameFa: string | null;
  intakeAt: string;
}

const STATUS_OPTIONS = [
  ["", "همه وضعیت‌ها"], ["registered", "ثبت‌شده"], ["pending_verification", "در انتظار تأیید"],
  ["under_assessment", "در حال ارزیابی"], ["approved", "تأییدشده"], ["active", "فعال"],
  ["suspended", "تعلیق"], ["closed", "بسته"], ["rejected", "ردشده"],
] as const;

export function BeneficiaryTable({ canCreate, sensitiveMasked }: { canCreate: boolean; sensitiveMasked: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const pageSize = 20;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    apiFetch<Row[]>(`/api/v1/office/beneficiaries?${params.toString()}`)
      .then((d) => {
        if (!cancelled) setRows(d);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    fetch(`/api/v1/office/beneficiaries?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled) setTotal(j?.meta?.total ?? 0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [page, q, status]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی نام، موبایل یا کد ملی…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map(([code, label]) => (
                <SelectItem key={code || "all"} value={code || "all"}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {canCreate && (
            <Button asChild>
              <Link href="/office/beneficiaries/new"><Plus className="h-4 w-4" /> ثبت همراه نور</Link>
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              همراهی یافت نشد — با «ثبت همراه نور» اولین پرونده را بسازید.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="px-4 py-3 text-start font-medium">کد</th>
                    <th className="px-4 py-3 text-start font-medium">همراه نور</th>
                    <th className="px-4 py-3 text-start font-medium">موبایل</th>
                    <th className="px-4 py-3 text-start font-medium">کد ملی</th>
                    <th className="px-4 py-3 text-start font-medium">وضعیت</th>
                    <th className="px-4 py-3 text-start font-medium">ثبت‌نام</th>
                    <th className="px-4 py-3 text-start font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b) => (
                    <tr key={b.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3 text-xs font-bold ltr-iso">{b.beneficiaryCode}</td>
                      <td className="px-4 py-3 font-medium">{b.name}</td>
                      <td className="px-4 py-3 text-xs ltr-iso">{b.phone ?? "—"}</td>
                      <td className="px-4 py-3 text-xs ltr-iso">{b.nationalId ?? (sensitiveMasked ? "●●●" : "—")}</td>
                      <td className="px-4 py-3"><StatusBadge family="beneficiary" value={b.status} label={b.statusFa} /></td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatJalali(b.intakeAt)}</td>
                      <td className="px-4 py-3">
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/office/beneficiaries/${b.id}`}>پرونده</Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>مجموع: {toFaDigits(total.toLocaleString("en-US"))} همراه نور</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</Button>
          <span className="ltr-iso">صفحه {toFaDigits(page)}</span>
          <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage((p) => p + 1)}>بعدی</Button>
        </div>
      </div>
    </div>
  );
}
