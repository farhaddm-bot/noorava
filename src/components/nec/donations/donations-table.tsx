"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Plus, Search } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string;
  donationNo: string;
  donorLabel: string;
  isAnonymous: boolean;
  type: string;
  restriction: string;
  isMonetary: boolean;
  amountToman: number;
  inKindValueToman: number | null;
  channel: string;
  status: string;
  campaignTitleFa: string | null;
  receiptNo: string | null;
  donatedAt: string;
}

const TYPE_FA: Record<string, string> = {
  general: "عمومی", case: "پرونده", campaign: "کمپین", recurring: "مستمر", corporate: "سازمانی", in_kind: "غیرنقدی",
};
const CHANNEL_FA: Record<string, string> = {
  online_gateway: "درگاه", bank_transfer: "بانکی", pos: "کارت‌خوان", cash: "نقدی", in_kind: "غیرنقدی", recurring_auto: "مستمر", other: "سایر",
};
const RESTRICTION_FA: Record<string, string> = {
  unrestricted: "آزاد", case: "مقید به پرونده", campaign: "مقید به کمپین", program: "مقید به برنامه",
};

export function DonationsTable({ canRecord }: { canRecord: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [verifiedSum, setVerifiedSum] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (q.trim()) params.set("q", q.trim());
    if (status) params.set("status", status);
    if (type) params.set("type", type);
    fetch(`/api/v1/office/donations?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        setRows(j?.data ?? []);
        setTotal(j?.meta?.total ?? 0);
        setVerifiedSum(j?.meta?.verifiedSumToman ?? 0);
      })
      .catch(() => setRows([]));
  }, [page, q, status, type]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="جستجوی شماره کمک یا نام خیر…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="ps-9" />
          </div>
          <Select value={status} onValueChange={(v) => { setStatus(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-40"><SelectValue placeholder="همه وضعیت‌ها" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="verified">تأییدشده</SelectItem>
              <SelectItem value="pending">در انتظار پرداخت</SelectItem>
              <SelectItem value="failed">ناموفق</SelectItem>
              <SelectItem value="refunded">بازگشت‌شده</SelectItem>
              <SelectItem value="partially_refunded">بازگشت جزئی</SelectItem>
              <SelectItem value="cancelled">لغوشده</SelectItem>
            </SelectContent>
          </Select>
          <Select value={type} onValueChange={(v) => { setType(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-40"><SelectValue placeholder="همه انواع" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه انواع</SelectItem>
              {Object.entries(TYPE_FA).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          {canRecord && <RecordDonationDialog open={dialogOpen} onOpenChange={setDialogOpen} onDone={load} />}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>جمع کمک‌های تأییدشده در نتیجهٔ فعلی: <b className="text-foreground">{formatMoney(verifiedSum)}</b></span>
        <span>{toFaDigits(total)} کمک</span>
      </div>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">کمکی یافت نشد.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-start text-muted-foreground">
                    <th className="p-3 text-start font-medium">شماره</th>
                    <th className="p-3 text-start font-medium">خیر</th>
                    <th className="p-3 text-start font-medium">مبلغ</th>
                    <th className="p-3 text-start font-medium">نوع</th>
                    <th className="p-3 text-start font-medium">کانال</th>
                    <th className="p-3 text-start font-medium">مقید</th>
                    <th className="p-3 text-start font-medium">وضعیت</th>
                    <th className="p-3 text-start font-medium">تاریخ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="border-b transition-colors hover:bg-muted/30">
                      <td className="p-3 font-medium">
                        <Link href={`/office/donations/${d.id}`} className="text-primary hover:underline ltr-iso">{d.donationNo}</Link>
                        {d.receiptNo && <div className="text-[10px] text-muted-foreground ltr-iso">رسید: {d.receiptNo}</div>}
                      </td>
                      <td className="p-3">{d.isAnonymous ? <Badge variant="outline">ناشناس</Badge> : d.donorLabel}</td>
                      <td className="p-3 ltr-iso">{d.isMonetary ? formatMoney(d.amountToman) : `کالا (${d.inKindValueToman ? formatMoney(d.inKindValueToman) : "—"})`}</td>
                      <td className="p-3">{TYPE_FA[d.type] ?? d.type}</td>
                      <td className="p-3">{CHANNEL_FA[d.channel] ?? d.channel}</td>
                      <td className="p-3 text-xs">{RESTRICTION_FA[d.restriction] ?? d.restriction}</td>
                      <td className="p-3"><StatusBadge family="donation" value={d.status} /></td>
                      <td className="p-3 text-muted-foreground">{formatJalali(d.donatedAt)}</td>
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
    </div>
  );
}

const CHANNELS: Array<[string, string]> = [
  ["bank_transfer", "کارت به کارت / حواله"],
  ["pos", "کارت‌خوان حضوری"],
  ["cash", "نقدی (صندوق)"],
  ["in_kind", "کمک غیرنقدی"],
  ["other", "سایر"],
];

function RecordDonationDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", type: "general", channel: "bank_transfer", amountToman: "", inKindDescription: "", inKindValueToman: "", isAnonymous: false, note: "" });

  const submit = async () => {
    setLoading(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {
        type: form.type,
        channel: form.channel,
        isAnonymous: form.isAnonymous,
      };
      if (form.firstName.trim()) payload.guest = { firstName: form.firstName.trim(), lastName: form.lastName.trim() || "—", phone: form.phone.trim() };
      if (form.channel === "in_kind") {
        payload.inKindDescription = form.inKindDescription;
        if (form.inKindValueToman) payload.inKindValueToman = form.inKindValueToman;
      } else {
        payload.amountToman = form.amountToman;
      }
      if (form.note.trim()) payload.note = form.note.trim();
      const res = await apiFetch<{ donationNo: string; receiptNo: string }>("/api/v1/office/donations", { method: "POST", body: payload });
      onOpenChange(false);
      onDone();
      alert(`کمک ${res.donationNo} ثبت شد — رسید ${res.receiptNo}`);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.userMessage : "خطا در ثبت کمک");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button><Plus className="h-4 w-4" /> ثبت کمک (دفتری)</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>ثبت کمک مالی/غیرنقدی با مدرک</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid grid-cols-3 gap-2">
            <div><Label>نام</Label><Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></div>
            <div><Label>نام خانوادگی</Label><Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></div>
            <div><Label>موبایل</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="09…" /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>نوع</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">عمومی</SelectItem>
                  <SelectItem value="campaign">کمپین</SelectItem>
                  <SelectItem value="case">پرونده</SelectItem>
                  <SelectItem value="corporate">سازمانی</SelectItem>
                  <SelectItem value="in_kind">غیرنقدی</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>کانال</Label>
              <Select value={form.channel} onValueChange={(v) => setForm({ ...form, channel: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{CHANNELS.map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          {form.channel === "in_kind" ? (
            <>
              <div><Label>شرح کمک غیرنقدی</Label><Textarea value={form.inKindDescription} onChange={(e) => setForm({ ...form, inKindDescription: e.target.value })} rows={2} /></div>
              <div><Label>ارزش تقریبی (تومان)</Label><Input value={form.inKindValueToman} onChange={(e) => setForm({ ...form, inKindValueToman: e.target.value })} inputMode="numeric" /></div>
            </>
          ) : (
            <div><Label>مبلغ (تومان)</Label><Input value={form.amountToman} onChange={(e) => setForm({ ...form, amountToman: e.target.value })} inputMode="numeric" /></div>
          )}
          <div className="flex items-center justify-between rounded-lg border p-3">
            <Label htmlFor="anon">کمک ناشناس ثبت شود؟</Label>
            <Switch id="anon" checked={form.isAnonymous} onCheckedChange={(v) => setForm({ ...form, isAnonymous: v })} />
          </div>
          <div><Label>یادداشت (شماره پیگیری واریز و …)</Label><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={loading}>
            {loading && <Loader2 className="me-2 h-4 w-4 animate-spin" />} ثبت و صدور رسید
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
