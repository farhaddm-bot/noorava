"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; campaignNo: string; titleFa: string; coverImagePath: string | null;
  goalAmountToman: number; collectedToman: number; remainingToman: number; percent: number;
  status: string; statusFa: string; visibility: string; startAt: string; endAt: string;
  ownerNameFa: string; caseCount: number; donationCount: number;
}

const STATUS_FA: Record<string, string> = {
  draft: "پیش‌نویس", pending_approval: "در انتظار تأیید", scheduled: "زمان‌بندی‌شده", active: "فعال",
  paused: "موقتاً متوقف", completed: "پایان‌یافته", cancelled: "لغوشده", archived: "بایگانی",
};
const STATUS_TONE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground", pending_approval: "bg-amber-100 text-amber-800",
  scheduled: "bg-sky-100 text-sky-800", active: "bg-emerald-100 text-emerald-800",
  paused: "bg-orange-100 text-orange-800", completed: "bg-teal-100 text-teal-800",
  cancelled: "bg-red-100 text-red-800", archived: "bg-muted text-muted-foreground",
};

export function CampaignsTable({ canCreate }: { canCreate: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    fetch(`/api/v1/office/campaigns?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { setRows(j?.data ?? []); setTotal(j?.meta?.total ?? 0); })
      .catch(() => setRows([]));
  }, [page, q, status]);
  useEffect(load, [load]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی کمپین…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-44"><SelectValue placeholder="همه وضعیت‌ها" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              {Object.entries(STATUS_FA).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          {canCreate && <CreateCampaignDialog open={createOpen} onOpenChange={setCreateOpen} onDone={load} />}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">کمپینی یافت نشد.</div>
          ) : (
            <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((c) => (
                <Link key={c.id} href={`/office/campaigns/${c.id}`} className="group overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md">
                  <div className="relative h-28 w-full overflow-hidden bg-muted">
                    {c.coverImagePath ? (
                      <img src={c.coverImagePath} alt={c.titleFa} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">بدون تصویر جلد</div>
                    )}
                    <span className={`absolute end-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_TONE[c.status] ?? ""}`}>{c.statusFa}</span>
                  </div>
                  <div className="space-y-2 p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold group-hover:text-primary">{c.titleFa}</h3>
                      <span className="ltr-iso text-[10px] text-muted-foreground">{c.campaignNo}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${c.percent}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="ltr-iso">{formatMoney(c.collectedToman)} از {formatMoney(c.goalAmountToman)}</span>
                      <span>{toFaDigits(c.percent)}٪</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{toFaDigits(c.caseCount)} پرونده · {toFaDigits(c.donationCount)} کمک</span>
                      <span>{c.ownerNameFa}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{formatJalali(c.startAt)} تا {formatJalali(c.endAt)}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">جمعاً {toFaDigits(total)} کمپین — انتشار هر کمپین نیازمند تأیید شخصی غیر از مالک است (تفکیک وظایف).</p>
    </div>
  );
}

function CreateCampaignDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ titleFa: "", descriptionFa: "", goalAmountToman: "", startAt: "", endAt: "", targetAudience: "", termsFa: "", options: "" });

  const submit = async () => {
    setLoading(true); setError("");
    try {
      await apiFetch("/api/v1/office/campaigns", {
        method: "POST",
        body: {
          titleFa: form.titleFa,
          descriptionFa: form.descriptionFa,
          goalAmountToman: form.goalAmountToman,
          startAt: form.startAt ? new Date(form.startAt).toISOString() : undefined,
          endAt: form.endAt ? new Date(form.endAt).toISOString() : undefined,
          targetAudience: form.targetAudience || undefined,
          termsFa: form.termsFa || undefined,
          donationOptionsToman: form.options ? form.options.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
        },
      });
      onOpenChange(false);
      onDone();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.userMessage : "خطا در ایجاد کمپین");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> کمپین جدید</Button></DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>ایجاد کمپین (پیش‌نویس)</DialogTitle></DialogHeader>
        <div className="grid gap-3 py-2">
          <div><Label>عنوان</Label><Input value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} /></div>
          <div><Label>توضیحات</Label><Textarea rows={3} value={form.descriptionFa} onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })} /></div>
          <div className="grid grid-cols-3 gap-2">
            <div><Label>هدف (تومان)</Label><Input value={form.goalAmountToman} onChange={(e) => setForm({ ...form, goalAmountToman: e.target.value })} inputMode="numeric" /></div>
            <div><Label>شروع</Label><Input type="date" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} /></div>
            <div><Label>پایان</Label><Input type="date" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} /></div>
          </div>
          <div><Label>مبالغ پیشنهادی (با کاما)</Label><Input value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} placeholder="500000,1000000,2000000" dir="ltr" /></div>
          <div><Label>مخاطب هدف</Label><Input value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })} /></div>
          <div><Label>قواعد و مقررات کمپین</Label><Textarea rows={2} value={form.termsFa} onChange={(e) => setForm({ ...form, termsFa: e.target.value })} /></div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={loading}>{loading && <Loader2 className="me-2 h-4 w-4 animate-spin" />} ایجاد پیش‌نویس</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
