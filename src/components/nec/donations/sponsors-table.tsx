"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Loader2, Plus, Search } from "lucide-react";
import { toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; sponsorCode: string; nameFa: string; nameEn: string | null; status: string;
  phone: string | null; email: string | null; contractCount: number; representativeCount: number; committedToman: number;
}

export function SponsorsTable({ canCreate }: { canCreate: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (q.trim()) params.set("q", q.trim());
    fetch(`/api/v1/office/sponsors?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { setRows(j?.data ?? []); setTotal(j?.meta?.total ?? 0); })
      .catch(() => setRows([]));
  }, [page, q]);
  useEffect(load, [load]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی سازمان حامی…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          {canCreate && <CreateSponsorDialog open={createOpen} onOpenChange={setCreateOpen} onDone={load} />}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">سازمانی ثبت نشده است.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="p-3 text-start font-medium">کد</th>
                    <th className="p-3 text-start font-medium">سازمان</th>
                    <th className="p-3 text-start font-medium">وضعیت</th>
                    <th className="p-3 text-start font-medium">قراردادها</th>
                    <th className="p-3 text-start font-medium">تعهد مالی</th>
                    <th className="p-3 text-start font-medium">نمایندگان</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className="border-b transition-colors hover:bg-muted/30">
                      <td className="p-3">
                        <Link href={`/office/sponsors/${s.id}`} className="text-primary hover:underline ltr-iso">{s.sponsorCode}</Link>
                      </td>
                      <td className="p-3 font-medium">{s.nameFa}<div className="text-[10px] text-muted-foreground ltr-iso">{s.nameEn ?? ""}</div></td>
                      <td className="p-3">
                        <Badge variant={s.status === "active" ? "secondary" : s.status === "suspended" ? "destructive" : "outline"}>
                          {s.status === "active" ? "فعال" : s.status === "suspended" ? "معلق" : "بایگانی"}
                        </Badge>
                      </td>
                      <td className="p-3">{toFaDigits(s.contractCount)}</td>
                      <td className="p-3 ltr-iso font-bold">{formatMoney(s.committedToman)}</td>
                      <td className="p-3">{toFaDigits(s.representativeCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function CreateSponsorDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [f, setF] = useState({ nameFa: "", nameEn: "", legalType: "شرکت سهامی خاص", registrationNo: "", economicCode: "", legalNationalId: "", phone: "", email: "", website: "", address: "" });

  const submit = async () => {
    setLoading(true); setError("");
    try {
      await apiFetch("/api/v1/office/sponsors", { method: "POST", body: { ...f, nameEn: f.nameEn || undefined } });
      onOpenChange(false);
      onDone();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.userMessage : "خطا در ایجاد سازمان");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> سازمان حامی جدید</Button></DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>ثبت سازمان حامی</DialogTitle></DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid grid-cols-2 gap-2">
            <div><Label>نام فارسی *</Label><Input value={f.nameFa} onChange={(e) => setF({ ...f, nameFa: e.target.value })} /></div>
            <div><Label>نام انگلیسی</Label><Input value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} dir="ltr" /></div>
            <div><Label>نوع حقوقی</Label><Input value={f.legalType} onChange={(e) => setF({ ...f, legalType: e.target.value })} /></div>
            <div><Label>شماره ثبت</Label><Input value={f.registrationNo} onChange={(e) => setF({ ...f, registrationNo: e.target.value })} dir="ltr" /></div>
            <div><Label>شناسه ملی حقوقی</Label><Input value={f.legalNationalId} onChange={(e) => setF({ ...f, legalNationalId: e.target.value })} dir="ltr" /></div>
            <div><Label>کد اقتصادی</Label><Input value={f.economicCode} onChange={(e) => setF({ ...f, economicCode: e.target.value })} dir="ltr" /></div>
            <div><Label>تلفن</Label><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" /></div>
            <div><Label>ایمیل</Label><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" /></div>
          </div>
          <div><Label>نشانی</Label><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={loading || !f.nameFa.trim()}>{loading && <Loader2 className="me-2 h-4 w-4 animate-spin" />} ثبت سازمان</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
