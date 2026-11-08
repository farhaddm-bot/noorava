"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Rep { id: string; person: { firstName: string; lastName: string }; titleFa: string | null; isPrimary: boolean; status: string; userId: string | null }
interface Installment { id: string; seq: number; dueOn: string; amountToman: number; status: string; paidAt: string | null }
interface Contract { id: string; contractNo: string; titleFa: string; status: string; totalCommittedToman: number; startsOn: string | null; endsOn: string | null; _count: { installments: number } }
interface Doc { id: string; kind: string; createdAt: string; sizeBytes: number }
interface Donation { id: string; donationNo: string; amountToman: number; status: string; donatedAt: string; receipt: { receiptNo: string } | null }
interface Detail {
  id: string; sponsorCode: string; nameFa: string; nameEn: string | null; status: string;
  legalType: string | null; registrationNo: string | null; economicCode: string | null; legalNationalId: string | null;
  website: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null;
  representatives: Rep[]; contracts: Contract[]; documents: Doc[]; donations: Donation[];
}

const KIND_FA: Record<string, string> = { contract: "قرارداد", license: "مجوز", report: "گزارش", receipt: "رسید", other: "سایر" };
const INST_FA: Record<string, string> = { pending: "در انتظار", paid: "پرداخت‌شده", overdue: "معوق", cancelled: "لغوشده" };

export function SponsorDetailPanel({ sponsorId, perms }: { sponsorId: string; perms: { manage: boolean; manageDocs: boolean; installments: boolean } }) {
  const [s, setS] = useState<Detail | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [repOpen, setRepOpen] = useState(false);
  const [contractOpen, setContractOpen] = useState(false);
  const [setupToken, setSetupToken] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<Detail>(`/api/v1/office/sponsors/${sponsorId}`).then(setS).catch(() => setS(null));
  }, [sponsorId]);
  useEffect(load, [load]);

  if (!s) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const run = async (key: string, fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(key); setMsg("");
    try { await fn(); setMsg(okMsg); load(); } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); } finally { setBusy(""); }
  };

  const paid = s.contracts.reduce((a, c) => a + c.totalCommittedToman, 0);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span>{s.nameFa} <span className="text-sm font-normal text-muted-foreground ltr-iso">({s.sponsorCode})</span></span>
            <Badge variant={s.status === "active" ? "secondary" : "destructive"}>{s.status === "active" ? "فعال" : s.status}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <F label="نوع حقوقی" value={s.legalType ?? "—"} />
          <F label="شماره ثبت" value={s.registrationNo ?? "—"} />
          <F label="شناسه ملی" value={s.legalNationalId ?? "—"} />
          <F label="کد اقتصادی" value={s.economicCode ?? "—"} />
          <F label="تلفن" value={s.phone ?? "—"} />
          <F label="ایمیل" value={s.email ?? "—"} />
          <F label="مجموع تعهدات" value={formatMoney(paid)} />
          <F label="قراردادها" value={toFaDigits(s.contracts.length)} />
        </CardContent>
      </Card>

      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-base">
              نمایندگان مجاز
              {perms.manage && <Button size="sm" variant="outline" onClick={() => setRepOpen(true)}><Plus className="h-3 w-3" /> افزودن</Button>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {s.representatives.length === 0 && <p className="text-muted-foreground">نماینده‌ای ثبت نشده است.</p>}
            {s.representatives.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
                <span className="font-medium">{r.person.firstName} {r.person.lastName}</span>
                <span className="text-muted-foreground">{r.titleFa ?? ""}</span>
                {r.isPrimary && <Badge>اصلی</Badge>}
                {r.status === "active" ? <Badge variant="secondary">فعال</Badge> : <Badge variant="destructive">لغوشده</Badge>}
                {perms.manage && r.status === "active" && (
                  <Button size="sm" variant="ghost" disabled={busy === `rev-${r.id}`} onClick={() => run(`rev-${r.id}`, () => apiFetch(`/api/v1/office/sponsors/${s.id}/representatives/${r.id}`, { method: "DELETE" }), "دسترسی لغو شد")}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-base">
              اسناد
              {perms.manageDocs && <UploadDoc sponsorId={s.id} onDone={load} />}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {s.documents.length === 0 && <p className="text-muted-foreground">سندی بارگذاری نشده است.</p>}
            {s.documents.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                <span>{KIND_FA[doc.kind] ?? doc.kind}</span>
                <span className="text-muted-foreground">{formatJalali(doc.createdAt)}</span>
                <a href={`/api/v1/office/sponsor-documents/${doc.id}`} className="text-primary hover:underline">دریافت</a>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            قراردادهای حمایتی
            {perms.manage && <Button size="sm" variant="outline" onClick={() => setContractOpen(true)}><Plus className="h-3 w-3" /> قرارداد جدید</Button>}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {s.contracts.length === 0 && <p className="text-muted-foreground">قراردادی ثبت نشده است.</p>}
          {s.contracts.map((ct) => (
            <ContractBlock key={ct.id} contract={ct} perms={perms} busy={busy} run={run} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">تاریخچه کمک‌های سازمانی</CardTitle></CardHeader>
        <CardContent className="space-y-1.5 text-xs">
          {s.donations.length === 0 && <p className="text-muted-foreground">کمکی ثبت نشده است.</p>}
          {s.donations.map((dn) => (
            <div key={dn.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
              <a href={`/office/donations/${dn.id}`} className="ltr-iso font-medium text-primary hover:underline">{dn.donationNo}</a>
              <span className="ltr-iso">{formatMoney(dn.amountToman)}</span>
              <Badge variant="secondary">{dn.status === "verified" ? "تأییدشده" : dn.status}</Badge>
              <span className="text-muted-foreground">{formatJalali(dn.donatedAt)}</span>
              {dn.receipt && <span className="ltr-iso text-[10px] text-muted-foreground">رسید: {dn.receipt.receiptNo}</span>}
            </div>
          ))}
        </CardContent>
      </Card>

      <AddRepDialog open={repOpen} onOpenChange={setRepOpen} sponsorId={s.id} onDone={load} onToken={setSetupToken} />
      <AddContractDialog open={contractOpen} onOpenChange={setContractOpen} sponsorId={s.id} onDone={load} />

      <Dialog open={!!setupToken} onOpenChange={(v) => !v && setSetupToken(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>توکن یک‌بارمصرف ورود نماینده</DialogTitle></DialogHeader>
          <p className="text-sm leading-relaxed">
            این توکن فقط همین یک‌بار نمایش داده می‌شود. آن را از طریق کانال امن به نماینده بدهید؛ نماینده با لینک زیر رمز خود را تعیین می‌کند:
          </p>
          <p className="break-all rounded-lg bg-muted p-3 text-xs ltr-iso" dir="ltr">{`${typeof window !== "undefined" ? window.location.origin : ""}/reset-password?token=${setupToken}`}</p>
          <DialogFooter><Button onClick={() => setSetupToken(null)}>ثبت شد</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ContractBlock({ contract: ct, perms, busy, run }: {
  contract: Contract & { installments?: Installment[] }; perms: { manage: boolean; installments: boolean }; busy: string;
  run: (key: string, fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  const [count, setCount] = useState("4");
  const [firstDue, setFirstDue] = useState("");
  const insts = ct.installments ?? [];

  const paid = insts.filter((i) => i.status === "paid").reduce((a, i) => a + i.amountToman, 0);
  const percent = ct.totalCommittedToman > 0 ? Math.min(100, Math.floor((paid / ct.totalCommittedToman) * 100)) : 0;

  return (
    <div className="rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold ltr-iso">{ct.contractNo}</span>
        <span>{ct.titleFa}</span>
        <Badge variant={ct.status === "active" ? "secondary" : ct.status === "draft" ? "outline" : ct.status === "completed" ? "default" : "destructive"}>
          {ct.status === "draft" ? "پیش‌نویس" : ct.status === "active" ? "فعال" : ct.status === "completed" ? "تکمیل" : "فسخ"}
        </Badge>
        <span className="ltr-iso">تعهد: {formatMoney(ct.totalCommittedToman)}</span>
        {ct.startsOn && <span className="text-muted-foreground">{formatJalali(ct.startsOn)} — {ct.endsOn ? formatJalali(ct.endsOn) : "…"}</span>}
        {perms.manage && ct.status === "draft" && (
          <Button size="sm" disabled={busy === `act-${ct.id}`} onClick={() => run(`act-${ct.id}`, () => apiFetch(`/api/v1/office/sponsor-contracts/${ct.id}/actions`, { method: "POST", body: { action: "activate" } }), "قرارداد فعال شد")}>فعال‌سازی</Button>
        )}
        {perms.manage && ct.status === "active" && (
          <Button size="sm" variant="destructive" disabled={busy === `term-${ct.id}`} onClick={() => { const r = prompt("دلیل فسخ:"); if (r) run(`term-${ct.id}`, () => apiFetch(`/api/v1/office/sponsor-contracts/${ct.id}/actions`, { method: "POST", body: { action: "terminate", reason: r } }), "فسخ شد"); }}>فسخ</Button>
        )}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <div className="mt-2 space-y-1">
        {insts.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-2 py-1.5">
            <span>قسط {toFaDigits(i.seq)}</span>
            <span className="text-muted-foreground">سررسید: {formatJalali(i.dueOn)}</span>
            <span className="ltr-iso font-bold">{formatMoney(i.amountToman)}</span>
            <Badge variant={i.status === "paid" ? "secondary" : i.status === "cancelled" ? "destructive" : "outline"}>{INST_FA[i.status] ?? i.status}</Badge>
            {i.paidAt && <span className="text-[10px] text-muted-foreground">{formatJalali(i.paidAt)}</span>}
            {perms.installments && i.status === "pending" && (
              <span className="flex gap-1">
                <Button size="sm" disabled={busy === `pay-${i.id}`} onClick={() => run(`pay-${i.id}`, () => apiFetch(`/api/v1/office/sponsor-installments/${i.id}/actions`, { method: "POST", body: { action: "pay" } }), "قسط پرداخت و کمک سازمانی ثبت شد")}>ثبت پرداخت</Button>
                <Button size="sm" variant="ghost" onClick={() => run(`cx-${i.id}`, () => apiFetch(`/api/v1/office/sponsor-installments/${i.id}/actions`, { method: "POST", body: { action: "cancel" } }), "لغو شد")}>لغو</Button>
              </span>
            )}
          </div>
        ))}
      </div>
      {perms.installments && ["draft", "active"].includes(ct.status) && insts.every((i) => i.status !== "pending") && (
        <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-2">
          <div><Label>تعداد اقساط</Label><Input value={count} onChange={(e) => setCount(e.target.value)} className="w-20" inputMode="numeric" /></div>
          <div><Label>اولین سررسید</Label><Input type="date" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} /></div>
          <Button size="sm" variant="outline" disabled={!firstDue || busy === `gen-${ct.id}`} onClick={() => run(`gen-${ct.id}`, () => apiFetch(`/api/v1/office/sponsor-contracts/${ct.id}/actions`, { method: "POST", body: { action: "generate-installments", count: Number(count), firstDueOn: new Date(firstDue).toISOString() } }), "برنامه اقساط تولید شد")}>تولید اقساط</Button>
        </div>
      )}
    </div>
  );
}

function UploadDoc({ sponsorId, onDone }: { sponsorId: string; onDone: () => void }) {
  const upload = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "contract");
    await fetch(`/api/v1/office/sponsors/${sponsorId}/documents`, {
      method: "POST", body: fd, credentials: "same-origin",
      headers: { "X-CSRF-Token": document.cookie.match(/nec_csrf=([^;]+)/)?.[1] ? decodeURIComponent(document.cookie.match(/nec_csrf=([^;]+)/)![1]!) : "" },
    });
    onDone();
  };
  return (
    <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-dashed px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted/40">
      {fileLabel()}
      <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </label>
  );
  function fileLabel() {
    return <><Plus className="h-3 w-3" /> بارگذاری سند</>;
  }
}

function AddRepDialog({ open, onOpenChange, sponsorId, onDone, onToken }: { open: boolean; onOpenChange: (v: boolean) => void; sponsorId: string; onDone: () => void; onToken: (t: string) => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [f, setF] = useState({ firstName: "", lastName: "", phone: "", email: "", titleFa: "" });
  const submit = async () => {
    setLoading(true); setError("");
    try {
      const res = await apiFetch<{ representativeId: string; setupToken?: string }>(`/api/v1/office/sponsors/${sponsorId}/representatives`, {
        method: "POST",
        body: { ...f, email: f.email || undefined, titleFa: f.titleFa || undefined },
      });
      onOpenChange(false);
      onDone();
      if (res.setupToken) onToken(res.setupToken);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.userMessage : "خطا در افزودن نماینده");
    } finally {
      setLoading(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>افزودن نماینده مجاز سازمان</DialogTitle></DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid grid-cols-2 gap-2">
            <div><Label>نام</Label><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></div>
            <div><Label>نام خانوادگی</Label><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></div>
            <div><Label>موبایل *</Label><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="09…" /></div>
            <div><Label>ایمیل</Label><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" /></div>
          </div>
          <div><Label>سمت</Label><Input value={f.titleFa} onChange={(e) => setF({ ...f, titleFa: e.target.value })} /></div>
          <p className="text-[11px] text-muted-foreground">برای حساب جدید، یک توکن یک‌بارمصرف تعیین رمز صادر می‌شود (فقط یک‌بار نمایش داده می‌شود).</p>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter><Button onClick={submit} disabled={loading || !f.firstName || !f.lastName || !f.phone}>{loading && <Loader2 className="me-2 h-4 w-4 animate-spin" />} افزودن</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddContractDialog({ open, onOpenChange, sponsorId, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; sponsorId: string; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [f, setF] = useState({ titleFa: "", description: "", totalCommittedToman: "", startsOn: "", endsOn: "" });
  const submit = async () => {
    setLoading(true); setError("");
    try {
      await apiFetch(`/api/v1/office/sponsors/${sponsorId}/contracts`, {
        method: "POST",
        body: {
          titleFa: f.titleFa,
          description: f.description || undefined,
          totalCommittedToman: f.totalCommittedToman,
          startsOn: f.startsOn ? new Date(f.startsOn).toISOString() : undefined,
          endsOn: f.endsOn ? new Date(f.endsOn).toISOString() : undefined,
        },
      });
      onOpenChange(false);
      onDone();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.userMessage : "خطا در ایجاد قرارداد");
    } finally {
      setLoading(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>قرارداد حمایتی جدید (پیش‌نویس)</DialogTitle></DialogHeader>
        <div className="grid gap-3 py-2">
          <div><Label>عنوان</Label><Input value={f.titleFa} onChange={(e) => setF({ ...f, titleFa: e.target.value })} /></div>
          <div><Label>مبلغ تعهد (تومان)</Label><Input value={f.totalCommittedToman} onChange={(e) => setF({ ...f, totalCommittedToman: e.target.value })} inputMode="numeric" /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>شروع</Label><Input type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /></div>
            <div><Label>پایان</Label><Input type="date" value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></div>
          </div>
          <div><Label>توضیحات</Label><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter><Button onClick={submit} disabled={loading || !f.titleFa || !f.totalCommittedToman}>{loading && <Loader2 className="me-2 h-4 w-4 animate-spin" />} ایجاد</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function F({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
