"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Plus, Search, Users } from "lucide-react";
import { toFaDigits } from "@/lib/jalali";

interface Row {
  id: string;
  nameFa: string | null;
  address: string | null;
  memberCount: number;
  members: Array<{ id: string; personId: string; name: string; relation: string; isHead: boolean }>;
  beneficiaries: Array<{ beneficiaryCode: string; status: string }>;
}

const REL_FA: Record<string, string> = {
  head: "سرپرست", spouse: "همسر", child: "فرزند", parent: "والد", guardian: "سرپرست قانونی",
  dependent: "متکی", sibling: "خواهر/برادر", other: "سایر",
};

export function HouseholdsPanel() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ nameFa: "", address: "", headQuery: "", headPersonId: "", headName: "" });
  const [headResults, setHeadResults] = useState<Array<{ id: string; firstName: string; lastName: string }>>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams({ pageSize: "50" });
    if (q.trim()) params.set("q", q.trim());
    apiFetch<Row[]>(`/api/v1/office/households?${params.toString()}`)
      .then(setRows)
      .catch(() => setRows([]));
  }, [q]);
  useEffect(() => {
    load();
  }, [load]);

  async function create() {
    setPending(true);
    setError(null);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/office/households", {
        method: "POST",
        body: {
          nameFa: form.nameFa || undefined,
          address: form.address || undefined,
          headPersonId: form.headPersonId || undefined,
        },
      });
      setOpen(false);
      setForm({ nameFa: "", address: "", headQuery: "", headPersonId: "", headName: "" });
      load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطا");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="جستجوی خانوار یا نام عضو…" value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" />
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4" /> خانوار جدید</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>ایجاد خانوار</DialogTitle>
              <DialogDescription>سرپرست به‌عنوان اولین عضو با نسبت «سرپرست» ثبت می‌شود.</DialogDescription>
            </DialogHeader>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>نام خانوار (مثلاً خانواده رضایی)</Label>
                <Input value={form.nameFa} onChange={(e) => setForm((f) => ({ ...f, nameFa: e.target.value }))} maxLength={150} />
              </div>
              <div className="space-y-1.5">
                <Label>نشانی</Label>
                <Input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} maxLength={500} />
              </div>
              <div className="space-y-1.5">
                <Label>سرپرست (از دفتر اشخاص)</Label>
                <div className="flex gap-2">
                  <Input value={form.headQuery} onChange={(e) => setForm((f) => ({ ...f, headQuery: e.target.value, headPersonId: "", headName: "" }))} placeholder="نام سرپرست…" />
                  <Button type="button" variant="outline" onClick={async () => {
                    if (form.headQuery.trim().length < 2) return;
                    const res = await apiFetch<Array<{ id: string; firstName: string; lastName: string }>>(`/api/v1/office/people?q=${encodeURIComponent(form.headQuery.trim())}&pageSize=8`);
                    setHeadResults(res);
                  }}>جستجو</Button>
                </div>
                {headResults.length > 0 && (
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border p-2">
                    {headResults.map((p) => (
                      <button key={p.id} type="button"
                        className={`block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-muted ${form.headPersonId === p.id ? "bg-secondary" : ""}`}
                        onClick={() => setForm((f) => ({ ...f, headPersonId: p.id, headName: `${p.firstName} ${p.lastName}` }))}>
                        {p.firstName} {p.lastName}
                      </button>
                    ))}
                  </div>
                )}
                {form.headName && <p className="text-xs text-primary">سرپرست انتخاب‌شده: {form.headName}</p>}
              </div>
            </div>
            <DialogFooter>
              <Button onClick={create} disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} ایجاد خانوار</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">خانواری ثبت نشده است.</div>
          ) : (
            <div className="grid gap-3 p-4 md:grid-cols-2">
              {rows.map((h) => (
                <Link key={h.id} href={`/office/households/${h.id}`} className="rounded-2xl border p-4 transition-shadow hover:shadow-md">
                  <div className="flex items-center justify-between">
                    <p className="font-bold">{h.nameFa ?? "خانوار"}</p>
                    <Badge variant="secondary" className="font-normal">{toFaDigits(h.memberCount)} عضو</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{h.address ?? "بدون نشانی"}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {h.members.slice(0, 5).map((m) => (
                      <Badge key={m.id} variant="outline" className="text-[10px] font-normal">
                        {m.name}{m.isHead ? " · سرپرست" : ` · ${REL_FA[m.relation] ?? m.relation}`}
                      </Badge>
                    ))}
                  </div>
                  {h.beneficiaries.length > 0 && (
                    <p className="mt-2 text-[11px] text-muted-foreground ltr-iso">
                      همراهان: {h.beneficiaries.map((b) => b.beneficiaryCode).join("، ")}
                    </p>
                  )}
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Users className="h-3.5 w-3.5" /> هر شخص هم‌زمان فقط عضو یک خانوار فعال است؛ خاتمه عضویت تاریخچه را حفظ می‌کند.
      </p>
    </div>
  );
}
