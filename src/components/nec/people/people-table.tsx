"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Search, UserPlus, GitCompareArrows } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface PersonRow {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  nationalId: string | null;
  status: string;
  verificationStatus: string;
  relations: string[];
  tags: string[];
  beneficiaryCode: string | null;
  beneficiaryStatus: string | null;
}

const RELATION_FA: Record<string, string> = {
  donor: "خیر", customer: "مشتری", beneficiary: "همراه نور", employee: "کارمند",
  volunteer: "داوطلب", corporate_representative: "نماینده سازمانی", other: "سایر",
};
const VERIFY_FA: Record<string, string> = {
  unverified: "تأییدنشده", pending: "در انتظار", verified: "تأییدشده", failed: "ناموفق",
};

export function PeopleTable({ canCreate }: { canCreate: boolean }) {
  const [rows, setRows] = useState<PersonRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [relation, setRelation] = useState("all");
  const pageSize = 20;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (q.trim()) params.set("q", q.trim());
    if (relation !== "all") params.set("relation", relation);
    apiFetch<PersonRow[]>(`/api/v1/office/people?${params.toString()}`)
      .then((d) => {
        if (!cancelled) setRows(d);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    fetch(`/api/v1/office/people?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled) setTotal(j?.meta?.total ?? 0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [page, q, relation]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی نام، موبایل، ایمیل یا کد ملی…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          <Select value={relation} onValueChange={(v) => { setRelation(v); setPage(1); }}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه نسبت‌ها</SelectItem>
              {Object.entries(RELATION_FA).map(([code, label]) => (
                <SelectItem key={code} value={code}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button asChild variant="outline">
            <Link href="/office/people?duplicates=1"><GitCompareArrows className="h-4 w-4" /> بررسی مغایرت‌ها</Link>
          </Button>
          {canCreate && (
            <Button asChild>
              <Link href="/office/people/new"><UserPlus className="h-4 w-4" /> شخص جدید</Link>
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">شخصی یافت نشد.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="px-4 py-3 text-start font-medium">شخص</th>
                    <th className="px-4 py-3 text-start font-medium">نسبت‌ها</th>
                    <th className="px-4 py-3 text-start font-medium">همراه نور</th>
                    <th className="px-4 py-3 text-start font-medium">تأیید هویت</th>
                    <th className="px-4 py-3 text-start font-medium">برچسب‌ها</th>
                    <th className="px-4 py-3 text-start font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-bold">{p.firstName} {p.lastName}</p>
                        <p className="text-xs text-muted-foreground ltr-iso">{p.phone ?? p.email ?? "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {p.relations.map((r) => (
                            <Badge key={r} variant="secondary" className="text-[10px] font-normal">{RELATION_FA[r] ?? r}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs ltr-iso">{p.beneficiaryCode ?? "—"}</td>
                      <td className="px-4 py-3 text-xs">{VERIFY_FA[p.verificationStatus] ?? p.verificationStatus}</td>
                      <td className="px-4 py-3">
                        <div className="flex max-w-48 flex-wrap gap-1">
                          {p.tags.slice(0, 3).map((t) => (
                            <Badge key={t} variant="outline" className="text-[10px] font-normal">{t}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/office/people/${p.id}`}>پرونده</Link>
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
        <span>مجموع: {toFaDigits(total.toLocaleString("en-US"))} شخص</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</Button>
          <span className="ltr-iso">صفحه {toFaDigits(page)}</span>
          <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage((p) => p + 1)}>بعدی</Button>
        </div>
      </div>
    </div>
  );
}
