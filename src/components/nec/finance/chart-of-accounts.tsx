"use client";

/**
 * Chart of accounts + accounting periods (STAGE 5 §2) — hierarchical tree with
 * posted balances, account creation (finance.account.manage), period closing.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { toFaDigits, formatJalali } from "@/lib/jalali";

interface AccountNode {
  id: string; code: string; nameFa: string; classification: string; normalSide: string; kind: string;
  isPostable: boolean; status: string; postedDebitToman: number; postedCreditToman: number;
  bankAccount?: { labelFa: string } | null;
  children: AccountNode[];
}
interface Period {
  id: string; nameFa: string; startDate: string; endDate: string; status: string; closedAt: string | null;
}

const CLASS_FA: Record<string, string> = {
  asset: "دارایی", liability: "بدهی", equity: "خالص دارایی", income: "درآمد", expense: "هزینه",
};

function Tree({ nodes, depth = 0 }: { nodes: AccountNode[]; depth?: number }) {
  return (
    <ul className={depth === 0 ? "space-y-1" : "space-y-1 border-e-2 border-muted pe-3 me-2 mt-1"}>
      {nodes.map((n) => (
        <li key={n.id}>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5" style={{ background: depth === 0 ? "hsl(var(--muted))" : undefined }}>
            <span className="flex items-center gap-2 text-xs">
              <span className="font-mono font-bold ltr-iso">{n.code}</span>
              <span className="font-bold">{n.nameFa}</span>
              <Badge variant="outline" className="text-[10px]">{CLASS_FA[n.classification] ?? n.classification}</Badge>
              {!n.isPostable && <Badge variant="secondary" className="text-[10px]">سرفصل</Badge>}
              {n.status !== "active" && <Badge variant="secondary" className="text-[10px]">بایگانی</Badge>}
              {n.bankAccount && <span className="text-[10px] text-muted-foreground">{n.bankAccount.labelFa}</span>}
            </span>
            <span className="text-[11px] text-muted-foreground ltr-iso">
              بدهکار {formatMoney(n.postedDebitToman)} · بستانکار {formatMoney(n.postedCreditToman)}
            </span>
          </div>
          {n.children.length > 0 && <Tree nodes={n.children} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}

export function ChartOfAccountsView() {
  const [tree, setTree] = useState<AccountNode[] | null>(null);
  const [periods, setPeriods] = useState<Period[] | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ code: "", nameFa: "", classification: "expense", normalSide: "debit", kind: "expense_admin", parentCode: "" });

  const load = useCallback(() => {
    fetch("/api/v1/office/finance/accounts", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setTree(j?.data ?? null)).catch(() => setTree(null));
    fetch("/api/v1/office/finance/periods", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setPeriods(j?.data ?? null)).catch(() => setPeriods(null));
  }, []);
  useEffect(load, [load]);

  const createAccount = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/finance/accounts", { method: "POST", body: { ...form, parentCode: form.parentCode || undefined } });
      setMsg("حساب ایجاد شد.");
      setShowForm(false);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const closePeriod = async (id: string) => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(`/api/v1/office/finance/periods/${id}/close`, { method: "POST", body: {} });
      setMsg("دورهٔ مالی با اعتبارسنجی بسته شد — ثبت جدید در آن ممنوع است.");
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  if (!tree || !periods) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            کدینگ حساب‌ها (سلسله‌مراتبی)
            <Button size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}><Plus className="me-1 h-4 w-4" /> حساب جدید</Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-[13px]">
          {showForm && (
            <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3 lg:grid-cols-6">
              <Input placeholder="کد (مثلاً 5210)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="ltr-iso" />
              <Input placeholder="نام حساب" value={form.nameFa} onChange={(e) => setForm({ ...form, nameFa: e.target.value })} />
              <Select value={form.classification} onValueChange={(v) => setForm({ ...form, classification: v, normalSide: v === "asset" || v === "expense" ? "debit" : "credit" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(CLASS_FA).map(([k, fa]) => <SelectItem key={k} value={k}>{fa}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["bank", "cash", "gateway_clearing", "restricted_fund", "unrestricted_net_asset", "donation_income", "sales_revenue", "other_income", "expense_program", "expense_admin", "expense_fundraising", "producer_payable", "cost_of_goods", "contra_income", "other"].map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input placeholder="کد والد (اختیاری)" value={form.parentCode} onChange={(e) => setForm({ ...form, parentCode: e.target.value })} className="ltr-iso" />
              <Button size="sm" disabled={busy || !form.code || !form.nameFa} onClick={createAccount}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} ثبت حساب</Button>
            </div>
          )}
          <Tree nodes={tree} />
          {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">دوره‌های مالی</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-[13px]">
          {periods.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <span className="text-xs font-bold">{p.nameFa}</span>
              <span className="text-[11px] text-muted-foreground ltr-iso">{formatJalali(new Date(p.startDate))} تا {formatJalali(new Date(p.endDate))}</span>
              {p.status === "closed" ? (
                <Badge variant="secondary">بسته‌شده {p.closedAt ? `(${formatJalali(new Date(p.closedAt))})` : ""}</Badge>
              ) : (
                <Badge className="bg-emerald-100 text-emerald-800">باز</Badge>
              )}
              {p.status !== "closed" && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => closePeriod(p.id)}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} بستن دوره</Button>
              )}
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">
            رویهٔ بستن: اعتبارسنجی «همهٔ تراکنش‌های دوره نهایی» + «توازن دفتر کل»، سپس قفل دوره. {toFaDigits(periods.length)} دوره تعریف شده است.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
