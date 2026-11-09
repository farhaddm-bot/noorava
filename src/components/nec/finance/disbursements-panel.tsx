"use client";

/**
 * Support disbursement console (STAGE 5 §5) — pays approved support cases with
 * the over-payment guard, installments, payee/method/reference, SoD actions
 * (create → approve → pay), and reversal. Headroom is shown before creation.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface Disbursement {
  id: string; disbursementNo: string; caseId: string; amountToman: number; installmentNo: number; installmentCount: number | null;
  status: string; paymentMethod: string; referenceNo: string | null; receiptNo: string | null; payeeNameSnapshot: string | null;
  paidAt: string | null; scheduledDate: string | null; note: string | null;
  theCase: { caseNo: string; title: string; paidAmountToman: number };
  bankAccount: { labelFa: string } | null;
  txn: { txnNo: string; id: string; bankStatementLineId: string | null } | null;
}
interface CaseLite { id: string; caseNo: string; title: string; approvedAmountToman: number | null; collectedAmountToman: number; paidAmountToman: number; status: string }
interface Headroom { approvedTotal: number; reserved: number; paid: number; remaining: number }

const STATUS_FA: Record<string, string> = {
  pending_approval: "در انتظار تأیید", approved: "تأییدشده", paid: "پرداخت‌شده", failed: "ناموفق", cancelled: "لغوشده", reversed: "ابطال‌شده",
};
const METHOD_FA: Record<string, string> = { bank_transfer: "انتقال بانکی", cash: "نقدی", pos: "کارت‌خوان" };

export function DisbursementsPanel() {
  const [rows, setRows] = useState<Disbursement[] | null>(null);
  const [cases, setCases] = useState<CaseLite[] | null>(null);
  const [banks, setBanks] = useState<Array<{ id: string; labelFa: string }>>([]);
  const [headroom, setHeadroom] = useState<Headroom | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ caseId: "", amountToman: 0, installmentNo: 1, installmentCount: "", paymentMethod: "bank_transfer", bankAccountId: "", note: "" });

  const load = useCallback(() => {
    fetch("/api/v1/office/finance/disbursements", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j?.data ?? null)).catch(() => setRows(null));
    fetch("/api/v1/office/finance/banks", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setBanks(j?.data ?? [])).catch(() => setBanks([]));
    fetch("/api/v1/office/cases?pageSize=100", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setCases((j?.data ?? []).filter((c: CaseLite) => c.status))).catch(() => setCases(null));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    if (!form.caseId) { setHeadroom(null); return; }
    fetch(`/api/v1/office/finance/disbursements?headroom=1&caseId=${form.caseId}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setHeadroom(j?.data ?? null))
      .catch(() => setHeadroom(null));
  }, [form.caseId]);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/finance/disbursements", {
        method: "POST",
        body: {
          caseId: form.caseId,
          amountToman: Number(form.amountToman),
          installmentNo: Number(form.installmentNo) || 1,
          installmentCount: form.installmentCount ? Number(form.installmentCount) : undefined,
          paymentMethod: form.paymentMethod,
          bankAccountId: form.bankAccountId || undefined,
          note: form.note || undefined,
        },
      });
      setMsg("درخواست پرداخت ثبت شد و در انتظار تأیید است.");
      setOpen(false);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const act = async (id: string, action: "approve" | "pay" | "cancel") => {
    setBusy(true); setMsg("");
    try {
      const body: Record<string, unknown> = { action };
      if (action === "pay") {
        const ref = prompt("شمارهٔ مرجع بانکی پرداخت (برای مغایرت‌گیری):") ?? undefined;
        body.referenceNo = ref;
        if (banks[0]) body.bankAccountId = banks[0].id;
      }
      await apiFetch(`/api/v1/office/finance/disbursements/${id}`, { method: "POST", body });
      setMsg({ approve: "تأیید شد — آمادهٔ پرداخت.", pay: "پرداخت انجام و در دفتر ثبت شد.", cancel: "لغو شد." }[action]);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  if (!rows || !cases) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            پرداخت‌های حمایتی مصوب
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button size="sm"><Plus className="me-1 h-4 w-4" /> درخواست پرداخت</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>پرداخت حمایتی — سقف مصوب رعایت می‌شود</DialogTitle></DialogHeader>
                <div className="space-y-3 text-[13px]">
                  <Select value={form.caseId} onValueChange={(v) => setForm({ ...form, caseId: v })}>
                    <SelectTrigger><SelectValue placeholder="پروندهٔ حمایتی" /></SelectTrigger>
                    <SelectContent>
                      {cases.map((c) => <SelectItem key={c.id} value={c.id}><span className="ltr-iso">{c.caseNo}</span> — {c.title.slice(0, 40)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {headroom && (
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2 text-[11px]">
                      <span>مصوب کل: <b className="ltr-iso">{formatMoney(headroom.approvedTotal)}</b></span>
                      <span>رزروشده: <b className="ltr-iso">{formatMoney(headroom.reserved)}</b></span>
                      <span>مانده مجاز: <b className={`ltr-iso ${headroom.remaining > 0 ? "text-emerald-700" : "text-red-600"}`}>{formatMoney(headroom.remaining)}</b></span>
                    </div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input type="number" placeholder="مبلغ (تومان)" value={form.amountToman || ""} onChange={(e) => setForm({ ...form, amountToman: Number(e.target.value) })} className="ltr-iso" />
                    <Input type="number" min={1} placeholder="قسط" value={form.installmentNo} onChange={(e) => setForm({ ...form, installmentNo: Number(e.target.value) })} className="ltr-iso" />
                    <Input type="number" min={1} placeholder="تعداد اقساط (اختیاری)" value={form.installmentCount} onChange={(e) => setForm({ ...form, installmentCount: e.target.value })} className="ltr-iso" />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Select value={form.paymentMethod} onValueChange={(v) => setForm({ ...form, paymentMethod: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(METHOD_FA).map(([k, fa]) => <SelectItem key={k} value={k}>{fa}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={form.bankAccountId} onValueChange={(v) => setForm({ ...form, bankAccountId: v })}>
                      <SelectTrigger><SelectValue placeholder="حساب بانکی (اختیاری)" /></SelectTrigger>
                      <SelectContent>{banks.map((b) => <SelectItem key={b.id} value={b.id}>{b.labelFa}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <Input placeholder="یادداشت" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                  <Button
                    size="sm"
                    disabled={busy || !form.caseId || form.amountToman <= 0 || (headroom ? form.amountToman > headroom.remaining : false)}
                    onClick={create}
                  >
                    {busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} ثبت درخواست
                  </Button>
                  {headroom && form.amountToman > headroom.remaining && (
                    <p className="text-xs font-bold text-red-600">مبلغ از ماندهٔ تأییدشدهٔ پرونده بیشتر است — پرداخت بیش از مصوب ممنوع است.</p>
                  )}
                </div>
              </DialogContent>
            </Dialog>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-[13px]">
          {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
          {rows.length === 0 && <p className="text-muted-foreground">پرداختی ثبت نشده است.</p>}
          {rows.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <span className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-bold ltr-iso">{d.disbursementNo}</span>
                <Badge variant={d.status === "paid" ? "default" : d.status === "reversed" || d.status === "cancelled" ? "destructive" : "secondary"} className="text-[10px]">{STATUS_FA[d.status] ?? d.status}</Badge>
                <span><span className="ltr-iso">{d.theCase.caseNo}</span> — {d.theCase.title.slice(0, 36)}</span>
                <span className="text-[10px] text-muted-foreground">قسط {toFaDigits(d.installmentNo)}{d.installmentCount ? ` از ${toFaDigits(d.installmentCount)}` : ""} · {METHOD_FA[d.paymentMethod] ?? d.paymentMethod}{d.payeeNameSnapshot ? ` · ${d.payeeNameSnapshot}` : ""}</span>
                {d.referenceNo && <span className="font-mono text-[10px] text-muted-foreground ltr-iso">مرجع: {d.referenceNo}</span>}
                {d.txn && <span className="font-mono text-[10px] text-muted-foreground ltr-iso">{d.txn.txnNo}{d.txn.bankStatementLineId ? " ✓" : ""}</span>}
              </span>
              <span className="flex items-center gap-2">
                <span className="font-bold ltr-iso">{formatMoney(d.amountToman)}</span>
                {d.paidAt && <span className="text-[10px] text-muted-foreground ltr-iso">{formatJalali(new Date(d.paidAt))}</span>}
                {d.status === "pending_approval" && (
                  <span className="flex gap-1">
                    <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(d.id, "approve")}>تأیید</Button>
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(d.id, "cancel")}>لغو</Button>
                  </span>
                )}
                {d.status === "approved" && (
                  <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(d.id, "pay")}>پرداخت</Button>
                )}
              </span>
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">
            قواعد: پرداخت فقط از ماندهٔ «مصوب» پرونده (جمع حمایت‌های تأییدشده منهای پرداخت‌های در جریان) · ایجادکننده ≠ تأییدکننده · هر پرداختِ انجام‌شده یک تراکنش دوبل با مرجع می‌سازد · ابطال با سطر آینه‌ای انجام می‌شود.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
