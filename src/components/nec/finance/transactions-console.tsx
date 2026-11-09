"use client";

/**
 * Financial transactions console (STAGE 5 §3–4) — create balanced double-entry
 * transactions, submit → approve (thresholds + SoD) → posted; reverse posted
 * entries via mirror transactions; attach supporting documents.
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

interface Line { accountCode: string; debitToman: number; creditToman: number; memo?: string }
interface Txn {
  id: string; txnNo: string; kind: string; status: string; date: string; amountToman: number;
  description: string; refNo: string | null; postingKind: string | null; category: string | null;
  entries: Array<{ id: string; debitToman: number; creditToman: number; memo: string | null; account: { code: string; nameFa: string } }>;
  approvals: Array<{ level: number; decision: string; approverUserId: string }>;
}
interface Account { id: string; code: string; nameFa: string; isPostable: boolean; status: string; children?: Account[] }

const KIND_FA: Record<string, string> = {
  income: "درآمد", expense: "هزینه", transfer: "انتقال", refund: "برگشت وجه", adjustment: "اصلاحیه", payment: "پرداخت", disbursement: "پرداخت حمایتی",
};
const STATUS_FA: Record<string, string> = {
  draft: "پیش‌نویس", pending_approval: "در انتظار تأیید", approved: "تأییدشده", posted: "ثبت‌شده", rejected: "ردشده", reversed: "ابطال‌شده",
};

const emptyLine = (): Line => ({ accountCode: "", debitToman: 0, creditToman: 0 });

export function TransactionsConsole() {
  const [rows, setRows] = useState<Txn[] | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [detail, setDetail] = useState<Txn | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState({ status: "", kind: "" });
  const [head, setHead] = useState({ kind: "expense", date: new Date().toISOString().slice(0, 10), description: "", category: "" });
  const [lines, setLines] = useState<Line[]>([emptyLine(), emptyLine()]);

  const load = useCallback(() => {
    const sp = new URLSearchParams();
    if (filter.status) sp.set("status", filter.status);
    if (filter.kind) sp.set("kind", filter.kind);
    fetch(`/api/v1/office/finance/transactions?${sp}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j?.data ?? null)).catch(() => setRows(null));
    fetch("/api/v1/office/finance/accounts", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setAccounts(j?.data ?? null)).catch(() => setAccounts(null));
  }, [filter.status, filter.kind]);
  useEffect(load, [load]);

  const flatten = (nodes: Account[]): Account[] => nodes.flatMap((n) => [n, ...(n.children ? flatten(n.children) : [])]);

  const balanced = lines.reduce((s, l) => s + (l.debitToman || 0), 0) === lines.reduce((s, l) => s + (l.creditToman || 0), 0) && lines.reduce((s, l) => s + (l.debitToman || 0), 0) > 0;

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/finance/transactions", {
        method: "POST",
        body: {
          ...head,
          date: head.date,
          lines: lines.map((l) => ({ accountCode: l.accountCode, debitToman: Number(l.debitToman) || 0, creditToman: Number(l.creditToman) || 0, memo: l.memo || undefined })),
          autoSubmit: true,
        },
      });
      setMsg("تراکنش ثبت و برای تأیید ارسال شد.");
      setOpen(false);
      setLines([emptyLine(), emptyLine()]);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const act = async (id: string, decision: "approved" | "rejected") => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(`/api/v1/office/finance/transactions/${id}/act`, { method: "POST", body: { decision } });
      setMsg(decision === "approved" ? "تأیید ثبت شد." : "تراکنش رد شد.");
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const reverse = async (id: string) => {
    setBusy(true); setMsg("");
    try {
      const reason = prompt("دلیل ابطال:") ?? "ابطال";
      await apiFetch(`/api/v1/office/finance/transactions/${id}/reverse`, { method: "POST", body: { reason } });
      setMsg("سطر ابطال (آینه‌ای) ثبت شد — ردیف اصلی دست‌نخورده ماند.");
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const openDetail = async (id: string) => {
    try {
      const j = await fetch(`/api/v1/office/finance/transactions/${id}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json());
      setDetail(j?.data ?? null);
    } catch { setDetail(null); }
  };

  if (!rows || !accounts) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const flat = flatten(accounts);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            تراکنش‌های مالی
            <span className="flex items-center gap-2">
              <Select value={filter.kind} onValueChange={(v) => setFilter({ ...filter, kind: v === "all" ? "" : v })}>
                <SelectTrigger className="h-8 w-32"><SelectValue placeholder="نوع" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">همه</SelectItem>
                  {Object.entries(KIND_FA).map(([k, fa]) => <SelectItem key={k} value={k}>{fa}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filter.status} onValueChange={(v) => setFilter({ ...filter, status: v === "all" ? "" : v })}>
                <SelectTrigger className="h-8 w-36"><SelectValue placeholder="وضعیت" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">همه</SelectItem>
                  {Object.entries(STATUS_FA).map(([k, fa]) => <SelectItem key={k} value={k}>{fa}</SelectItem>)}
                </SelectContent>
              </Select>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild><Button size="sm"><Plus className="me-1 h-4 w-4" /> تراکنش جدید</Button></DialogTrigger>
                <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
                  <DialogHeader><DialogTitle>ثبت تراکنش دوبل (بدهکار = بستانکار)</DialogTitle></DialogHeader>
                  <div className="space-y-3 text-[13px]">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Select value={head.kind} onValueChange={(v) => setHead({ ...head, kind: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(KIND_FA).filter(([k]) => k !== "disbursement").map(([k, fa]) => <SelectItem key={k} value={k}>{fa}</SelectItem>)}</SelectContent>
                      </Select>
                      <Input type="date" value={head.date} onChange={(e) => setHead({ ...head, date: e.target.value })} className="ltr-iso" />
                      <Input placeholder="دسته (اختیاری)" value={head.category} onChange={(e) => setHead({ ...head, category: e.target.value })} />
                    </div>
                    <Input placeholder="شرح تراکنش" value={head.description} onChange={(e) => setHead({ ...head, description: e.target.value })} />
                    <div className="space-y-2">
                      {lines.map((l, i) => (
                        <div key={i} className="grid gap-2 rounded-lg border bg-muted/30 p-2 sm:grid-cols-5">
                          <Select value={l.accountCode} onValueChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, accountCode: v } : x)))}>
                            <SelectTrigger className="h-8"><SelectValue placeholder="حساب" /></SelectTrigger>
                            <SelectContent>
                              {flat.filter((a) => a.isPostable && a.status === "active").map((a) => (
                                <SelectItem key={a.id} value={a.code}><span className="ltr-iso">{a.code}</span> — {a.nameFa}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Input type="number" placeholder="بدهکار" value={l.debitToman || ""} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, debitToman: Number(e.target.value), creditToman: e.target.value ? 0 : x.creditToman } : x)))} className="ltr-iso h-8" />
                          <Input type="number" placeholder="بستانکار" value={l.creditToman || ""} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, creditToman: Number(e.target.value), debitToman: e.target.value ? 0 : x.debitToman } : x)))} className="ltr-iso h-8" />
                          <Input placeholder="یادداشت" value={l.memo ?? ""} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, memo: e.target.value } : x)))} className="h-8" />
                          <Button size="sm" variant="ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))}>حذف</Button>
                        </div>
                      ))}
                      <div className="flex items-center justify-between">
                        <Button size="sm" variant="outline" onClick={() => setLines([...lines, emptyLine()])}><Plus className="me-1 h-3 w-3" /> سطر</Button>
                        <span className={`text-xs font-bold ${balanced ? "text-emerald-700" : "text-red-600"}`}>
                          جمع بدهکار: {formatMoney(lines.reduce((s, l) => s + (Number(l.debitToman) || 0), 0))} · جمع بستانکار: {formatMoney(lines.reduce((s, l) => s + (Number(l.creditToman) || 0), 0))}
                        </span>
                      </div>
                    </div>
                    <Button size="sm" disabled={busy || !balanced || !head.description} onClick={create}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} ارسال برای تأیید</Button>
                  </div>
                </DialogContent>
              </Dialog>
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-[13px]">
          {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
          {rows.length === 0 && <p className="text-muted-foreground">تراکنشی یافت نشد.</p>}
          {rows.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <button className="flex flex-wrap items-center gap-2 text-start" onClick={() => openDetail(t.id)}>
                <span className="font-mono text-xs font-bold ltr-iso">{t.txnNo}</span>
                <Badge variant="outline" className="text-[10px]">{KIND_FA[t.kind] ?? t.kind}</Badge>
                <Badge variant={t.status === "posted" ? "default" : t.status === "rejected" || t.status === "reversed" ? "destructive" : "secondary"} className="text-[10px]">{STATUS_FA[t.status] ?? t.status}</Badge>
                <span className="text-xs">{t.description.slice(0, 60)}</span>
                {t.refNo && <span className="font-mono text-[10px] text-muted-foreground ltr-iso">{t.refNo}</span>}
              </button>
              <span className="flex items-center gap-2">
                <span className="text-xs ltr-iso">{formatJalali(new Date(t.date))}</span>
                <span className="font-bold ltr-iso">{formatMoney(t.amountToman)}</span>
                {t.status === "pending_approval" && (
                  <span className="flex gap-1">
                    <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(t.id, "approved")}>تأیید</Button>
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(t.id, "rejected")}>رد</Button>
                  </span>
                )}
                {t.status === "posted" && t.postingKind !== "reversal" && (
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => reverse(t.id)}>ابطال</Button>
                )}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={Boolean(detail)} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle className="ltr-iso">{detail?.txnNo}</DialogTitle></DialogHeader>
          {detail && (
            <div className="space-y-3 text-[13px]">
              <p>{detail.description}</p>
              <div className="rounded-lg border">
                <div className="grid grid-cols-4 gap-1 border-b bg-muted/50 px-2 py-1 text-[11px] font-bold text-muted-foreground">
                  <span>حساب</span><span>بدهکار</span><span>بستانکار</span><span>یادداشت</span>
                </div>
                {detail.entries.map((e) => (
                  <div key={e.id} className="grid grid-cols-4 gap-1 border-b px-2 py-1 text-xs last:border-0">
                    <span><span className="ltr-iso">{e.account.code}</span> {e.account.nameFa}</span>
                    <span className="ltr-iso">{e.debitToman ? formatMoney(e.debitToman) : "—"}</span>
                    <span className="ltr-iso">{e.creditToman ? formatMoney(e.creditToman) : "—"}</span>
                    <span className="text-muted-foreground">{e.memo ?? "—"}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold text-muted-foreground">تاریخچهٔ وضعیت و تأییدها</p>
                {detail.approvals.length === 0 && <p className="text-xs text-muted-foreground">تأییدی ثبت نشده است.</p>}
                {detail.approvals.map((a, i) => (
                  <p key={i} className="text-xs">سطح {toFaDigits(a.level)}: {a.decision === "approved" ? "تأیید" : "رد"}</p>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
