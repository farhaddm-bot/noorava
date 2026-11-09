"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Plus } from "lucide-react";
import { formatJalali } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Policy {
  id: string; policyNo: string; nameFa: string; scopeType: string; version: number; isActive: boolean; linesJson: string; createdAt: string;
}
interface Entitlement {
  id: string; status: string; amountToman: number; quantity: number; policyVersion: number; percentSnapshotJson: string;
  producer: { person: { firstName: string; lastName: string }; producerNo: string };
  order: { orderNo: string }; product: { nameFa: string }; createdAt: string;
}
interface Payout {
  id: string; payoutNo: string; amountToman: number; status: string; method: string; createdAt: string;
  producer: { person: { firstName: string; lastName: string } };
}

export function RevenuePanel({ perms }: { perms: { policyManage: boolean; entitlementApprove: boolean; payoutCreate: boolean; payoutApprove: boolean } }) {
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [entitlements, setEntitlements] = useState<Entitlement[] | null>(null);
  const [payouts, setPayouts] = useState<Payout[] | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ nameFa: "", scopeType: "global", producerPercent: "70", foundationPercent: "25", expensePercent: "5" });

  const load = useCallback(() => {
    fetch("/api/v1/office/revenue/policies", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setPolicies(j?.data ?? [])).catch(() => setPolicies([]));
    fetch("/api/v1/office/revenue/entitlements?pageSize=50", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setEntitlements(j?.data ?? [])).catch(() => setEntitlements([]));
    fetch("/api/v1/office/revenue/payouts?pageSize=30", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json()).then((j) => setPayouts(j?.data ?? [])).catch(() => setPayouts([]));
  }, []);
  useEffect(load, [load]);

  const createPolicy = async () => {
    setBusy("policy"); setMsg("");
    try {
      await apiFetch("/api/v1/office/revenue/policies", { method: "POST", body: {
        nameFa: form.nameFa, scopeType: form.scopeType,
        lines: [
          { key: "producer", labelFa: "سهم تولیدگر", percent: Number(form.producerPercent) },
          { key: "foundation", labelFa: "سهم خیریه", percent: Number(form.foundationPercent) },
          { key: "production_expense", labelFa: "هزینه تولید", percent: Number(form.expensePercent) },
        ],
      }});
      setOpen(false); load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  const transitionEnt = async (id: string, to: string) => {
    setBusy(id); setMsg("");
    try { await apiFetch(`/api/v1/office/revenue/entitlements/${id}/actions`, { method: "POST", body: { to } }); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  const payoutAction = async (id: string, action: string) => {
    setBusy(id); setMsg("");
    try { await apiFetch(`/api/v1/office/revenue/payouts/${id}/actions`, { method: "POST", body: { action } }); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  return (
    <div className="space-y-4">
      {msg && <p className="text-destructive text-sm">{msg}</p>}
      <Tabs defaultValue="entitlements">
        <TabsList>
          <TabsTrigger value="entitlements">درآمدها</TabsTrigger>
          <TabsTrigger value="payouts">تسویه‌ها</TabsTrigger>
          <TabsTrigger value="policies">سیاست‌ها</TabsTrigger>
        </TabsList>

        <TabsContent value="entitlements">
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">سفارش</th><th className="p-3 text-start">تولیدگر</th>
                <th className="p-3 text-start">محصول</th><th className="p-3 text-start">مبلغ</th>
                <th className="p-3 text-start">وضعیت</th><th className="p-3 text-start">اقدام</th>
              </tr></thead>
              <tbody>
                {(entitlements ?? []).map((e) => (
                  <tr key={e.id} className="border-b last:border-0">
                    <td className="p-3 ltr-iso text-xs">{e.order.orderNo}</td>
                    <td className="p-3">{e.producer.person.firstName} {e.producer.person.lastName}</td>
                    <td className="p-3 text-xs">{e.product.nameFa}</td>
                    <td className="p-3">{formatMoney(e.amountToman)}</td>
                    <td className="p-3"><StatusBadge family="entitlement" value={e.status} /></td>
                    <td className="p-3">
                      {perms.entitlementApprove && e.status === "pending" && <Button size="sm" variant="outline" disabled={busy === e.id} onClick={() => transitionEnt(e.id, "approved")}>تأیید</Button>}
                      {perms.entitlementApprove && e.status === "approved" && <Button size="sm" variant="outline" disabled={busy === e.id} onClick={() => transitionEnt(e.id, "payable")}>قابل پرداخت</Button>}
                    </td>
                  </tr>
                ))}
                {entitlements && entitlements.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">درآمدی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="payouts">
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">کد تسویه</th><th className="p-3 text-start">تولیدگر</th>
                <th className="p-3 text-start">مبلغ</th><th className="p-3 text-start">وضعیت</th>
                <th className="p-3 text-start">اقدام</th>
              </tr></thead>
              <tbody>
                {(payouts ?? []).map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="p-3 ltr-iso text-xs">{p.payoutNo}</td>
                    <td className="p-3">{p.producer.person.firstName} {p.producer.person.lastName}</td>
                    <td className="p-3">{formatMoney(p.amountToman)}</td>
                    <td className="p-3"><StatusBadge family="payout" value={p.status} /></td>
                    <td className="p-3 space-x-1 rtl:space-x-reverse">
                      {perms.payoutApprove && p.status === "pending_approval" && <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => payoutAction(p.id, "approve")}>تأیید</Button>}
                      {perms.payoutApprove && p.status === "approved" && <Button size="sm" disabled={busy === p.id} onClick={() => payoutAction(p.id, "pay")}>پرداخت شد</Button>}
                    </td>
                  </tr>
                ))}
                {payouts && payouts.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">تسویه‌ای ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="policies">
          <div className="mb-3 flex justify-end">
            {perms.policyManage && (
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild><Button><Plus className="me-1 h-4 w-4" /> سیاست جدید</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>ایجاد نسخهٔ جدید سیاست سهیم‌سازی</DialogTitle></DialogHeader>
                  <div className="space-y-3 text-sm">
                    <Input placeholder="نام سیاست" value={form.nameFa} onChange={(e) => setForm({ ...form, nameFa: e.target.value })} />
                    <Select value={form.scopeType} onValueChange={(v) => setForm({ ...form, scopeType: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="global">سراسری</SelectItem>
                        <SelectItem value="producer">تولیدگر خاص (کد دستی)</SelectItem>
                      </SelectContent>
                    </Select>
                    <div className="grid grid-cols-3 gap-2">
                      <Input placeholder="تولیدگر ٪" inputMode="numeric" value={form.producerPercent} onChange={(e) => setForm({ ...form, producerPercent: e.target.value })} />
                      <Input placeholder="خیریه ٪" inputMode="numeric" value={form.foundationPercent} onChange={(e) => setForm({ ...form, foundationPercent: e.target.value })} />
                      <Input placeholder="هزینه تولید ٪" inputMode="numeric" value={form.expensePercent} onChange={(e) => setForm({ ...form, expensePercent: e.target.value })} />
                    </div>
                    <p className="text-xs text-muted-foreground">جمع درصدها باید دقیقاً ۱۰۰ باشد. نسخه‌های قبلی برای تاریخچه حفظ می‌شوند.</p>
                    {msg && <p className="text-destructive text-xs">{msg}</p>}
                    <Button className="w-full" onClick={createPolicy} disabled={busy === "policy" || !form.nameFa}>
                      {busy === "policy" ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} ایجاد نسخه
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">کد</th><th className="p-3 text-start">نام</th>
                <th className="p-3 text-start">دامنه</th><th className="p-3 text-start">نسخه</th>
                <th className="p-3 text-start">درصدها</th><th className="p-3 text-start">وضعیت</th>
              </tr></thead>
              <tbody>
                {(policies ?? []).map((p) => {
                  const lines = JSON.parse(p.linesJson) as Array<{ key: string; percent: number }>;
                  return (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="p-3 ltr-iso text-xs">{p.policyNo}</td>
                      <td className="p-3">{p.nameFa}</td>
                      <td className="p-3 text-xs">{p.scopeType === "global" ? "سراسری" : p.scopeType}</td>
                      <td className="p-3 ltr-iso text-xs">v{p.version}</td>
                      <td className="p-3 text-xs">{lines.map((l) => `${l.percent}٪`).join(" / ")}</td>
                      <td className="p-3">{p.isActive ? <StatusBadge family="product" value="published" /> : <StatusBadge family="product" value="archived" />}</td>
                    </tr>
                  );
                })}
                {policies && policies.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">سیاستی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
