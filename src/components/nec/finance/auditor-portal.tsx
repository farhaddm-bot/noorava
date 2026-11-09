"use client";

/**
 * Auditor portal (STAGE 5 §10) — READ-ONLY inspection of transactions,
 * disbursements, allocations, reconciliations + audit findings workflow.
 * No mutating surface: auditors hold zero write permissions by design.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, ShieldCheck } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface Overview {
  transactions: Array<{ id: string; txnNo: string; kind: string; status: string; date: string; amountToman: number; description: string; refNo: string | null; approvals: Array<{ level: number; decision: string }> }>;
  postedCount: number;
  disbursements: Array<{ id: string; disbursementNo: string; status: string; amountToman: number; referenceNo: string | null; theCase: { caseNo: string } }>;
  allocations: Array<{ id: string; targetType: string; amountToman: number; donation: { donationNo: string; restriction: string }; createdAt: string }>;
  reconciliation: Array<{ status: string; count: number }>;
  snapshots: Array<{ snapshotNo: string; status: string; version: number; publishedAt: string | null }>;
  openFindings: number;
}
interface Finding {
  id: string; findingNo: string; severity: string; subjectType: string; refNo: string | null;
  titleFa: string; detailFa: string; status: string; responseNote: string | null; createdAt: string;
}

const STATUS_FA: Record<string, string> = {
  pending_approval: "در انتظار تأیید", approved: "تأییدشده", posted: "ثبت‌شده", paid: "پرداخت‌شده",
  matched: "مطابق", unmatched: "بی‌مطابقت", ignored: "بی‌اثر", published: "منتشرشده", archived: "بایگانی",
  open: "باز", acknowledged: "پیگیری‌شده", resolved: "برطرف‌شده", closed: "بسته",
};

export function AuditorPortal() {
  const [data, setData] = useState<Overview | null>(null);
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ severity: "medium", subjectType: "FinancialTransaction", subjectId: "", refNo: "", titleFa: "", detailFa: "" });

  const load = useCallback(() => {
    fetch("/api/v1/office/audit-fin", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setData(j?.data ?? null)).catch(() => setData(null));
    fetch("/api/v1/office/audit-findings", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setFindings(j?.data ?? null)).catch(() => setFindings(null));
  }, []);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/audit-findings", {
        method: "POST",
        body: { ...form, subjectId: form.subjectId || undefined, refNo: form.refNo || undefined },
      });
      setMsg("یافتهٔ حسابرسی ثبت شد.");
      setOpen(false);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const act = async (id: string, action: "acknowledge" | "resolve" | "close") => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(`/api/v1/office/audit-findings/${id}`, { method: "POST", body: { action } });
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  if (!data || !findings) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> نگاه کلی حسابرسی (فقط‌خواندنی)</span>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button size="sm"><Plus className="me-1 h-4 w-4" /> ثبت یافته</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>یافتهٔ حسابرسی</DialogTitle></DialogHeader>
                <div className="space-y-3 text-[13px]">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Select value={form.severity} onValueChange={(v) => setForm({ ...form, severity: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="low">کم</SelectItem><SelectItem value="medium">متوسط</SelectItem><SelectItem value="high">زیاد</SelectItem></SelectContent>
                    </Select>
                    <Input placeholder="موضوع (مثلاً FinancialTransaction)" value={form.subjectType} onChange={(e) => setForm({ ...form, subjectType: e.target.value })} className="ltr-iso" />
                    <Input placeholder="شناسهٔ موضوع (اختیاری)" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className="ltr-iso" />
                  </div>
                  <Input placeholder="مرجع (مثلاً FTX-1405-00012)" value={form.refNo} onChange={(e) => setForm({ ...form, refNo: e.target.value })} className="ltr-iso" />
                  <Input placeholder="عنوان یافته" value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} />
                  <textarea className="h-24 w-full rounded-lg border bg-muted/30 p-2 text-xs" placeholder="شرح یافته..." value={form.detailFa} onChange={(e) => setForm({ ...form, detailFa: e.target.value })} />
                  <Button size="sm" disabled={busy || !form.titleFa || !form.detailFa} onClick={create}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} ثبت</Button>
                </div>
              </DialogContent>
            </Dialog>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-[13px]">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-lg bg-muted/40 px-3 py-2"><p className="text-[11px] text-muted-foreground">تراکنش‌های ثبت‌شده</p><p className="mt-1 font-extrabold ltr-iso">{toFaDigits(data.postedCount)}</p></div>
            <div className="rounded-lg bg-muted/40 px-3 py-2"><p className="text-[11px] text-muted-foreground">در جریان بررسی</p><p className="mt-1 font-extrabold ltr-iso">{toFaDigits(data.transactions.length)}</p></div>
            <div className="rounded-lg bg-muted/40 px-3 py-2"><p className="text-[11px] text-muted-foreground">سطرهای بی‌مطابقت بانک</p><p className="mt-1 font-extrabold ltr-iso">{toFaDigits(data.reconciliation.find((r) => r.status === "unmatched")?.count ?? 0)}</p></div>
            <div className="rounded-lg bg-muted/40 px-3 py-2"><p className="text-[11px] text-muted-foreground">یافته‌های باز</p><p className="mt-1 font-extrabold ltr-iso">{toFaDigits(data.openFindings)}</p></div>
            <div className="rounded-lg bg-muted/40 px-3 py-2"><p className="text-[11px] text-muted-foreground">نسخه‌های شفافیت</p><p className="mt-1 font-extrabold ltr-iso">{toFaDigits(data.snapshots.length)}</p></div>
          </div>

          <div>
            <p className="mb-1 text-[11px] font-bold text-muted-foreground">آخرین تراکنش‌های مالی و تأییدها</p>
            {data.transactions.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs">
                <span className="flex items-center gap-2">
                  <span className="font-mono font-bold ltr-iso">{t.txnNo}</span>
                  <Badge variant="outline" className="text-[10px]">{STATUS_FA[t.status] ?? t.status}</Badge>
                  <span>{t.description.slice(0, 44)}</span>
                  {t.refNo && <span className="font-mono text-[10px] text-muted-foreground ltr-iso">{t.refNo}</span>}
                </span>
                <span className="flex items-center gap-2">
                  {t.approvals.map((a, i) => <Badge key={i} variant="secondary" className="text-[10px]">سطح {toFaDigits(a.level)}: {a.decision === "approved" ? "تأیید" : "رد"}</Badge>)}
                  <span className="font-bold ltr-iso">{formatMoney(t.amountToman)}</span>
                </span>
              </div>
            ))}
          </div>

          <div>
            <p className="mb-1 text-[11px] font-bold text-muted-foreground">پرداخت‌های حمایتی در جریان/انجام‌شده</p>
            {data.disbursements.slice(0, 10).map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs">
                <span className="flex items-center gap-2">
                  <span className="font-mono font-bold ltr-iso">{d.disbursementNo}</span>
                  <Badge variant="outline" className="text-[10px]">{STATUS_FA[d.status] ?? d.status}</Badge>
                  <span className="ltr-iso">{d.theCase.caseNo}</span>
                  {d.referenceNo && <span className="font-mono text-[10px] text-muted-foreground ltr-iso">مرجع: {d.referenceNo}</span>}
                </span>
                <span className="font-bold ltr-iso">{formatMoney(d.amountToman)}</span>
              </div>
            ))}
          </div>

          <div>
            <p className="mb-1 text-[11px] font-bold text-muted-foreground">تخصیص‌های اخیر (دفتر الحاقی)</p>
            {data.allocations.slice(0, 10).map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-lg border px-3 py-1.5 text-xs">
                <span><span className="ltr-iso">{a.donation.donationNo}</span> → {a.targetType} <span className="text-[10px] text-muted-foreground">({a.donation.restriction})</span></span>
                <span className="ltr-iso">{formatMoney(a.amountToman)}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">یافته‌های حسابرسی</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-[13px]">
          {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
          {findings.length === 0 && <p className="text-muted-foreground">یافته‌ای ثبت نشده است.</p>}
          {findings.map((f) => (
            <div key={f.id} className="rounded-lg border px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold ltr-iso">{f.findingNo}</span>
                  <Badge variant={f.severity === "high" ? "destructive" : f.severity === "medium" ? "secondary" : "outline"} className="text-[10px]">{f.severity === "high" ? "زیاد" : f.severity === "medium" ? "متوسط" : "کم"}</Badge>
                  <Badge variant={f.status === "open" ? "destructive" : f.status === "closed" ? "secondary" : "default"} className="text-[10px]">{STATUS_FA[f.status] ?? f.status}</Badge>
                  <span className="font-bold">{f.titleFa}</span>
                  {f.refNo && <span className="font-mono text-[10px] text-muted-foreground ltr-iso">{f.refNo}</span>}
                </span>
                <span className="flex gap-1">
                  {f.status === "open" && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(f.id, "acknowledge")}>پیگیری</Button>}
                  {f.status === "acknowledged" && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(f.id, "resolve")}>برطرف شد</Button>}
                  {f.status === "resolved" && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(f.id, "close")}>بستن</Button>}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{f.detailFa.slice(0, 200)}</p>
              {f.responseNote && <p className="mt-1 text-[11px] text-emerald-700">پاسخ مالی: {f.responseNote}</p>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
