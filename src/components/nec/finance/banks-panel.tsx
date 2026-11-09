"use client";

/**
 * Bank reconciliation console (STAGE 5 §6) — bank accounts, documented CSV
 * import, suggested candidates (reference / amount+date), manual match /
 * ignore / unmatch with audit trail. Unmatched lines are never auto-invalid.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Upload } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { formatJalali } from "@/lib/jalali";

interface Bank { id: string; labelFa: string; bankName: string; accountNumberMasked: string; bookBalanceToman: number; financeAccount: { code: string } }
interface Line {
  id: string; lineNo: number; txnDate: string; direction: string; amountToman: number;
  referenceNo: string | null; description: string | null; status: string; matchRule: string | null; note: string | null;
  matchedTxn: { txnNo: string; description: string } | null;
  import: { importNo: string };
}
interface Import_ { id: string; importNo: string; rowCount: number; matchedCount: number; createdAt: string }
interface Candidate { txnId: string; txnNo: string; date: string; amountToman: number; kind: string; description: string; rule: string }

const RULE_FA: Record<string, string> = { reference: "شمارهٔ مرجع", amount_date: "مبلغ + تاریخ", manual: "دستی" };

export function BanksPanel() {
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [active, setActive] = useState<string>("");
  const [lines, setLines] = useState<Line[] | null>(null);
  const [imports, setImports] = useState<Import_[] | null>(null);
  const [candidates, setCandidates] = useState<Record<string, Candidate[]>>({});
  const [csv, setCsv] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const loadBanks = useCallback(() => {
    fetch("/api/v1/office/finance/banks", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => {
      setBanks(j?.data ?? null);
      if (j?.data?.[0] && !active) setActive(j.data[0].id);
    }).catch(() => setBanks(null));
  }, [active]);
  useEffect(loadBanks, [loadBanks]);

  const loadLines = useCallback(() => {
    if (!active) return;
    fetch(`/api/v1/office/finance/banks/${active}/import`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => {
      setLines(j?.data?.lines ?? null);
      setImports(j?.data?.imports ?? null);
    }).catch(() => { setLines(null); setImports(null); });
  }, [active]);
  useEffect(loadLines, [loadLines]);

  const suggest = async (lineId: string) => {
    try {
      const j = await fetch(`/api/v1/office/finance/banks/lines?suggest=${lineId}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json());
      setCandidates((c) => ({ ...c, [lineId]: j?.data ?? [] }));
    } catch { /* ignore */ }
  };

  const doImport = async () => {
    setBusy(true); setMsg("");
    try {
      const today = new Date().toISOString().slice(0, 10);
      await apiFetch(`/api/v1/office/finance/banks/${active}/import`, {
        method: "POST",
        body: { csv, periodStart: today, periodEnd: today },
      });
      setMsg("صورت‌حساب وارد شد؛ سطرها در انتظار مغایرت‌گیری‌اند.");
      setCsv("");
      loadLines();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const match = async (lineId: string, txnId: string) => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(`/api/v1/office/finance/banks/lines/${lineId}`, { method: "POST", body: { action: "match", txnId } });
      setMsg("مطابقت با ثبت حسابرسی انجام شد.");
      loadLines();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const ignore = async (lineId: string) => {
    setBusy(true); setMsg("");
    try {
      const note = prompt("دلیل بی‌اثرسازی (اختیاری):") ?? undefined;
      await apiFetch(`/api/v1/office/finance/banks/lines/${lineId}`, { method: "POST", body: { action: "ignore", note } });
      loadLines();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const unmatch = async (lineId: string) => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(`/api/v1/office/finance/banks/lines/${lineId}`, { method: "POST", body: { action: "unmatch" } });
      loadLines();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  if (!banks) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">حساب‌های بانکی</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-[13px]">
          {banks.length === 0 && <p className="text-muted-foreground">حساب بانکی ثبت نشده است.</p>}
          {banks.map((b) => (
            <button key={b.id} onClick={() => setActive(b.id)} className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start ${active === b.id ? "border-primary bg-primary/5" : ""}`}>
              <span className="text-xs font-bold">{b.bankName} — {b.labelFa} <span className="ltr-iso text-muted-foreground">({b.accountNumberMasked})</span></span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-muted-foreground ltr-iso">{b.financeAccount.code}</span>
                <span className="font-bold ltr-iso">{formatMoney(b.bookBalanceToman)}</span>
              </span>
            </button>
          ))}
        </CardContent>
      </Card>

      {active && (
        <>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-base">
                ورود صورت‌حساب بانکی (CSV مستندشده)
                <span className="text-[10px] font-normal text-muted-foreground">قالب: date,amount,reference,description[,direction]</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[13px]">
              <textarea
                className="h-28 w-full rounded-lg border bg-muted/30 p-2 font-mono text-xs ltr-iso"
                placeholder={"2026-11-01,50000000,REF-8812,deposit, ,in\n2026-11-03,2400000,REF-8813,transfer out,in"}
                value={csv}
                onChange={(e) => setCsv(e.target.value)}
              />
              <Button size="sm" disabled={busy || !csv.trim()} onClick={doImport}>{busy ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Upload className="me-1 h-4 w-4" />} ورود صورت‌حساب</Button>
              {imports && imports.length > 0 && (
                <p className="text-[11px] text-muted-foreground">واردات‌ها: {imports.map((i) => `${i.importNo} (${i.rowCount} سطر)`).join(" · ")}</p>
              )}
              {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">سطرهای صورت‌حساب و مغایرت‌گیری</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-[13px]">
              {!lines && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
              {lines && lines.length === 0 && <p className="text-muted-foreground">سطری موجود نیست.</p>}
              {lines?.map((l) => (
                <div key={l.id} className="rounded-lg border px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs">
                      <Badge variant={l.status === "matched" ? "default" : l.status === "ignored" ? "secondary" : "destructive"} className="text-[10px]">
                        {l.status === "matched" ? "مطابقت‌شده" : l.status === "ignored" ? "بی‌اثر" : "بدون مطابقت"}
                      </Badge>
                      {l.matchRule && <span className="text-[10px] text-muted-foreground">({RULE_FA[l.matchRule] ?? l.matchRule})</span>}
                      <span className="ltr-iso">{formatJalali(new Date(l.txnDate))}</span>
                      <span className={l.direction === "in" ? "font-bold text-emerald-700 ltr-iso" : "font-bold text-red-700 ltr-iso"}>
                        {l.direction === "in" ? "+" : "−"}{formatMoney(l.amountToman)}
                      </span>
                      {l.referenceNo && <span className="font-mono text-[10px] text-muted-foreground ltr-iso">{l.referenceNo}</span>}
                      {l.description && <span className="text-muted-foreground">{l.description}</span>}
                      {l.matchedTxn && <span className="font-mono text-[10px] ltr-iso">↔ {l.matchedTxn.txnNo}</span>}
                    </span>
                    <span className="flex gap-1">
                      {l.status === "unmatched" && (
                        <>
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => suggest(l.id)}>پیشنهادها</Button>
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => ignore(l.id)}>بی‌اثر</Button>
                        </>
                      )}
                      {l.status === "matched" && (
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => unmatch(l.id)}>لغو مطابقت</Button>
                      )}
                    </span>
                  </div>
                  {candidates[l.id] && (
                    <div className="mt-2 space-y-1 rounded-lg bg-muted/40 p-2">
                      <p className="text-[10px] font-bold text-muted-foreground">کاندیدهای پیشنهادی (هیچ سطر بی‌مطابقت خودکار نامعتبر فرض نمی‌شود):</p>
                      {candidates[l.id].length === 0 && <p className="text-[11px] text-muted-foreground">کاندیدی یافت نشد — تطبیق دستی با شمارهٔ تراکنش لازم است.</p>}
                      {candidates[l.id].map((c) => (
                        <div key={c.txnId} className="flex items-center justify-between gap-2">
                          <span className="text-[11px]">
                            <span className="font-mono ltr-iso">{c.txnNo}</span> · {c.description.slice(0, 40)} · <span className="ltr-iso">{formatMoney(c.amountToman)}</span>
                            <Badge variant="outline" className="ms-1 text-[10px]">{RULE_FA[c.rule] ?? c.rule}</Badge>
                          </span>
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={busy} onClick={() => match(l.id, c.txnId)}>تطبیق</Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
