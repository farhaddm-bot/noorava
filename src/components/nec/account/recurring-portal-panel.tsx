"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Plan {
  id: string; planNo: string; amountToman: number; frequency: string; status: string; restriction: string;
  targetLabel: string | null; startOn: string; endOn: string | null; nextChargeAt: string | null; lastChargeAt: string | null;
  failureCount: number;
  recentCharges: Array<{ donationNo: string; amountToman: number; status: string; donatedAt: string }>;
}

const FREQ_FA: Record<string, string> = { daily: "روزانه", weekly: "هفتگی", monthly: "ماهانه" };
const STATUS_FA: Record<string, string> = { active: "فعال", paused: "متوقف", cancelled: "لغوشده", completed: "تکمیل" };

export function RecurringPortalPanel() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(() => {
    apiFetch<Plan[]>("/api/v1/public/me/recurring").then(setPlans).catch(() => setPlans([]));
  }, []);
  useEffect(load, [load]);

  const act = async (id: string, action: string) => {
    setBusy(`${id}-${action}`); setMsg("");
    try {
      const body: Record<string, unknown> = { action };
      if (action === "cancel") body.reason = prompt("دلیل لغو حمایت مستمر:") ?? "لغو توسط خیر";
      await apiFetch(`/api/v1/public/me/recurring/${id}/actions`, { method: "POST", body });
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally {
      setBusy("");
    }
  };

  const updateAmount = async (id: string, amountToman: string) => {
    setBusy(`${id}-amt`); setMsg("");
    try {
      await apiFetch(`/api/v1/public/me/recurring/${id}/actions`, { method: "PATCH", body: { amountToman } });
      setMsg("مبلغ طرح به‌روزرسانی شد");
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          پرداخت خودکار ماهانه/هفتگی با مرجع بانکیِ درگاه — اطلاعات کارت شما هرگز ذخیره نمی‌شود.
        </p>
        <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> طرح جدید</Button>
      </div>

      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}

      {plans === null ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : plans.length === 0 ? (
        <Card><CardContent className="p-10 text-center text-sm text-muted-foreground">
          هنوز طرح مستمری نساخته‌اید — با «طرح جدید» حمایت ماهانهٔ خود را آغاز کنید.
        </CardContent></Card>
      ) : (
        plans.map((p) => (
          <Card key={p.id}>
            <CardHeader className="pb-2">
              <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                <span className="ltr-iso">{p.planNo}</span>
                <span className="flex items-center gap-2">
                  <Badge variant={p.status === "active" ? "secondary" : p.status === "paused" ? "destructive" : "outline"}>{STATUS_FA[p.status] ?? p.status}</Badge>
                  {p.failureCount > 0 && <Badge variant="destructive">{toFaDigits(p.failureCount)} خطای پیاپی</Badge>}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <F label="مبلغ" value={formatMoney(p.amountToman)} />
              <F label="دوره" value={FREQ_FA[p.frequency] ?? p.frequency} />
              <F label="شارژ بعدی" value={p.nextChargeAt ? formatJalali(p.nextChargeAt) : "—"} />
              <F label="مقصد" value={p.restriction === "unrestricted" ? "عمومی" : p.targetLabel ?? "—"} />
            </CardContent>
            <CardContent className="space-y-2 border-t pt-3 text-xs">
              <p className="font-medium">شارژهای اخیر:</p>
              {p.recentCharges.length === 0 && <p className="text-muted-foreground">هنوز شارژی انجام نشده است.</p>}
              {p.recentCharges.map((c) => (
                <div key={c.donationNo} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-1.5">
                  <span className="ltr-iso">{c.donationNo}</span>
                  <span className="ltr-iso">{formatMoney(c.amountToman)}</span>
                  <span className="text-muted-foreground">{c.status === "verified" ? "موفق" : c.status === "failed" ? "ناموفق" : "در انتظار"}</span>
                  <span className="text-muted-foreground">{formatJalali(c.donatedAt)}</span>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 pt-2">
                {p.status === "active" && <Button size="sm" variant="outline" disabled={busy.startsWith(p.id)} onClick={() => act(p.id, "pause")}>توقف موقت</Button>}
                {p.status === "paused" && <Button size="sm" variant="outline" disabled={busy.startsWith(p.id)} onClick={() => act(p.id, "resume")}>ادامه حمایت</Button>}
                {["active", "paused"].includes(p.status) && <Button size="sm" variant="ghost" disabled={busy.startsWith(p.id)} onClick={() => act(p.id, "cancel")}>لغو</Button>}
                <AmountEditDialog plan={p} onSave={(v) => updateAmount(p.id, v)} />
              </div>
            </CardContent>
          </Card>
        ))
      )}

      <CreatePlanDialog open={createOpen} onOpenChange={setCreateOpen} onDone={load} />
      <p className="text-xs text-muted-foreground">
        پرداخت ناموفق پس از ۳ روز دوباره تلاش می‌شود؛ پس از ۳ خطای پیاپی طرح متوقف و شما مطلع می‌شوید. <Link href="/account/donations" className="text-primary hover:underline">کمک‌های من →</Link>
      </p>
    </div>
  );
}

function AmountEditDialog({ plan, onSave }: { plan: Plan; onSave: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(plan.amountToman));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">تغییر مبلغ</Button></DialogTrigger>
      <DialogContent className="sm:max-w-xs">
        <DialogHeader><DialogTitle>تغییر مبلغ طرح {plan.planNo}</DialogTitle></DialogHeader>
        <div className="py-2"><Label>مبلغ ماهانه (تومان)</Label><Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" dir="ltr" /></div>
        <DialogFooter><Button onClick={() => { onSave(amount); setOpen(false); }}>ذخیره</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreatePlanDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [f, setF] = useState({ amountToman: "500000", frequency: "monthly", dayOfMonth: "1" });

  const submit = async () => {
    setLoading(true); setError("");
    try {
      await apiFetch("/api/v1/public/me/recurring", {
        method: "POST",
        body: { amountToman: f.amountToman, frequency: f.frequency, dayOfMonth: f.frequency === "monthly" ? Number(f.dayOfMonth) : undefined },
      });
      onOpenChange(false);
      onDone();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.userMessage : "خطا در ایجاد طرح");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>حمایت مستمر جدید</DialogTitle></DialogHeader>
        <div className="grid gap-3 py-2">
          <div><Label>مبلغ هر دوره (تومان — حداقل ۱۰۰٬۰۰۰)</Label><Input value={f.amountToman} onChange={(e) => setF({ ...f, amountToman: e.target.value })} inputMode="numeric" dir="ltr" /></div>
          <div>
            <Label>دوره</Label>
            <Select value={f.frequency} onValueChange={(v) => setF({ ...f, frequency: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">ماهانه</SelectItem>
                <SelectItem value="weekly">هفتگی</SelectItem>
                <SelectItem value="daily">روزانه</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {f.frequency === "monthly" && (
            <div><Label>روز ماه (۱–۳۱)</Label><Input value={f.dayOfMonth} onChange={(e) => setF({ ...f, dayOfMonth: e.target.value })} inputMode="numeric" dir="ltr" /></div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={loading}>{loading && <Loader2 className="me-2 h-4 w-4 animate-spin" />} ایجاد طرح</Button>
        </DialogFooter>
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
