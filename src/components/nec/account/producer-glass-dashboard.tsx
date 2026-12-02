"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { cn } from "@/lib/utils";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";
import {
  Coins,
  Hammer,
  LayoutDashboard,
  Loader2,
  Package,
  ScrollText,
  Store,
  Wallet,
} from "lucide-react";

interface Task {
  id: string; taskNo: string; quantity: number; completedQty: number; status: string; progressPercent: number;
  instructions: string | null; dueOn: string | null;
  workOrder: { workOrderNo: string; titleFa: string };
  product: { nameFa: string; sku: string } | null;
}
interface Payload {
  producers: Array<{ id: string; producerNo: string; person: { firstName: string; lastName: string }; workshop: { nameFa: string } | null }>;
  tasks: Task[];
  products: Array<{ id: string; productNo: string; nameFa: string; sku: string; status: string; priceToman: number; imagesJson: string | null }>;
  entitlements: Array<{ id: string; status: string; amountToman: number; order: { orderNo: string }; product: { nameFa: string }; createdAt: string }>;
  payouts: Array<{ id: string; payoutNo: string; amountToman: number; status: string; createdAt: string }>;
  ledger: Array<{ id: string; entryType: string; amountToman: number; description: string | null; createdAt: string }>;
  balances: { pending: number; approved: number; payable: number; paid: number; lifetimeEarned: number; currentBalance: number };
}

type SectionKey = "dashboard" | "tasks" | "products" | "earnings" | "payouts" | "ledger";

const NAV: Array<{ key: SectionKey; labelFa: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "dashboard", labelFa: "داشبورد", icon: LayoutDashboard },
  { key: "tasks", labelFa: "تکالیف تولید", icon: Hammer },
  { key: "products", labelFa: "محصولات من", icon: Package },
  { key: "earnings", labelFa: "درآمدها", icon: Coins },
  { key: "payouts", labelFa: "تسویه‌ها", icon: Wallet },
  { key: "ledger", labelFa: "دفتر کل", icon: ScrollText },
];

/**
 * Producer portal v2.0.0 — Dokan-style glass-neon dashboard.
 * Standalone visual shell (independent of the public theme), side rail
 * navigation, overview dashboard + section views. Data endpoints and task
 * actions are unchanged from v1 (same RBAC: producer-own scope only).
 */
export function ProducerGlassDashboard() {
  const [data, setData] = useState<Payload | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [section, setSection] = useState<SectionKey>("dashboard");

  const load = useCallback(() => {
    fetch("/api/v1/public/me/producer", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (j.ok) setData(j.data); else setErr(j?.error?.userMessage ?? "دسترسی ندارید"); })
      .catch(() => setErr("خطا در بارگذاری"));
  }, []);
  useEffect(load, [load]);

  const act = async (taskId: string, action: string, extra?: Record<string, unknown>) => {
    setBusy(taskId); setMsg("");
    try {
      await apiFetch(`/api/v1/public/me/producer/tasks/${taskId}/actions`, { method: "POST", body: { action, ...extra } });
      setMsg("ثبت شد.");
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  if (err) {
    return (
      <div className="glass-canvas rounded-2xl border p-8 text-center text-muted-foreground">{err}</div>
    );
  }
  if (!data) {
    return (
      <div className="glass-canvas rounded-2xl border p-8 text-center text-muted-foreground">
        <Loader2 className="mx-auto h-5 w-5 animate-spin" />
      </div>
    );
  }

  const producer = data.producers[0];
  const activeTasks = data.tasks.filter((t) => t.status === "assigned" || t.status === "in_progress").length;
  const published = data.products.filter((p) => p.status === "published").length;

  const balanceCards: Array<[string, number]> = [
    ["مانده فعلی", data.balances.currentBalance],
    ["در انتظار تأیید", data.balances.pending],
    ["تأییدشده", data.balances.approved],
    ["قابل پرداخت", data.balances.payable],
    ["دریافت‌شده", data.balances.paid],
  ];

  return (
    <div className="glass-canvas overflow-hidden rounded-2xl border shadow-2xl">
      <div className="flex min-h-[560px] flex-col lg:flex-row">
        {/* Side rail (Dokan-style) — start side in RTL */}
        <aside className="border-e lg:w-60 lg:shrink-0">
          <div className="flex items-center gap-3 px-4 py-4">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-secondary text-secondary-foreground neon-pulse">
              <Store className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold">{producer.person.firstName} {producer.person.lastName}</p>
              <p className="ltr-iso truncate text-[11px] text-muted-foreground">{producer.producerNo}</p>
            </div>
          </div>
          <div className="glass-divider" />
          <nav aria-label="ناوبری پرتال تولیدگر" className="hidden px-3 py-3 lg:block">
            {NAV.map((n) => {
              const Icon = n.icon;
              const active = section === n.key;
              return (
                <button
                  key={n.key}
                  onClick={() => setSection(n.key)}
                  className={cn(
                    "mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors",
                    active
                      ? "neon-active bg-primary font-bold text-primary-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{n.labelFa}</span>
                </button>
              );
            })}
          </nav>
          {/* Mobile: horizontal chip nav */}
          <div className="flex gap-1.5 overflow-x-auto px-3 py-3 lg:hidden">
            {NAV.map((n) => {
              const Icon = n.icon;
              const active = section === n.key;
              return (
                <button
                  key={n.key}
                  onClick={() => setSection(n.key)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors",
                    active
                      ? "bg-primary font-bold text-primary-foreground neon-active"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{n.labelFa}</span>
                </button>
              );
            })}
          </div>
          <div className="hidden px-4 py-3 text-[11px] leading-relaxed text-muted-foreground lg:block">
            پرتال تولیدگر — نورآوا
            <br />
            <span className="ltr-iso">Producer Portal · v2.0.0</span>
          </div>
        </aside>

        {/* Content area */}
        <div className="min-w-0 flex-1 p-4 lg:p-6">
          {msg && <p className="mb-3 text-sm text-state-success">{msg}</p>}

          {section === "dashboard" && (
            <div className="space-y-4">
              <div className="glass-kpi rounded-xl border p-5">
                <p className="text-lg font-extrabold">
                  خوش آمدید، {producer.person.firstName} {producer.person.lastName}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {producer.workshop ? `کارگاه: ${producer.workshop.nameFa} · ` : ""}
                  تکالیف فعال: {toFaDigits(activeTasks)} · محصولات منتشرشده: {toFaDigits(published)} · فقط سوابق خودتان نمایش داده می‌شود.
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-5">
                {balanceCards.map(([l, v]) => (
                  <Card key={l} className="neon-balance"><CardContent className="p-4">
                    <p className="text-xs text-muted-foreground">{l}</p>
                    <p className="mt-1 text-base font-extrabold neon-text ltr-iso">{formatMoney(v)}</p>
                  </CardContent></Card>
                ))}
              </div>
              <p className="text-sm font-bold">آخرین تکالیف</p>
              <div className="space-y-2">
                {data.tasks.slice(0, 3).map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                    <div>
                      <p className="font-bold">{t.product?.nameFa ?? t.workOrder.titleFa}</p>
                      <p className="ltr-iso text-xs text-muted-foreground">{t.taskNo}</p>
                    </div>
                    <StatusBadge family="ptask" value={t.status} />
                  </div>
                ))}
                {data.tasks.length === 0 && (
                  <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">تکلیفی ثبت نشده است.</p>
                )}
              </div>
              <Button size="sm" onClick={() => setSection("tasks")}>مشاهده همه تکالیف</Button>
            </div>
          )}

          {section === "tasks" && (
            <div className="space-y-3">
              <p className="text-sm font-extrabold">تکالیف تولید</p>
              {data.tasks.map((t) => (
                <Card key={t.id}><CardContent className="space-y-2 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold">{t.product?.nameFa ?? t.workOrder.titleFa}</p>
                      <p className="ltr-iso text-xs text-muted-foreground">{t.taskNo} · تعداد {toFaDigits(t.quantity)}{t.dueOn ? ` · مهلت ${formatJalali(t.dueOn)}` : ""}</p>
                    </div>
                    <StatusBadge family="ptask" value={t.status} />
                  </div>
                  {t.instructions && <p className="rounded-lg bg-muted p-2 text-xs leading-6">{t.instructions}</p>}
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${t.progressPercent}%` }} /></div>
                    <span className="text-xs">{toFaDigits(t.progressPercent)}٪</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {t.status === "assigned" && <Button size="sm" disabled={busy === t.id} onClick={() => act(t.id, "start")}>شروع کار</Button>}
                    {(t.status === "in_progress" || t.status === "rejected") && (
                      <>
                        <Input className="w-28" placeholder="درصد پیشرفت" inputMode="numeric" onKeyDown={(e) => {
                          if (e.key === "Enter") act(t.id, "progress", { progressPercent: Number((e.target as HTMLInputElement).value) });
                        }} />
                        <Button size="sm" variant="outline" disabled={busy === t.id} onClick={() => {
                          const v = prompt("درصد پیشرفت (۰ تا ۱۰۰):", String(t.progressPercent));
                          if (v !== null) act(t.id, "progress", { progressPercent: Number(v) });
                        }}>ثبت پیشرفت</Button>
                        <Button size="sm" disabled={busy === t.id} onClick={() => {
                          const v = prompt("تعداد تولیدشده:", String(t.completedQty || t.quantity));
                          if (v !== null) act(t.id, "submit", { completedQty: Number(v) });
                        }}>ارسال برای بررسی</Button>
                      </>
                    )}
                    {t.status === "submitted" && <p className="text-xs text-muted-foreground">در انتظار بررسی دفتر…</p>}
                  </div>
                </CardContent></Card>
              ))}
              {data.tasks.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">تکلیفی برای شما ثبت نشده است.</CardContent></Card>}
            </div>
          )}

          {section === "products" && (
            <Card><CardContent className="p-0">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-start">محصول</th><th className="p-3 text-start">قیمت فروش</th><th className="p-3 text-start">وضعیت</th>
                </tr></thead>
                <tbody>
                  {data.products.map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="p-3">{p.nameFa}</td>
                      <td className="p-3 ltr-iso">{formatMoney(p.priceToman)}</td>
                      <td className="p-3"><StatusBadge family="product" value={p.status} /></td>
                    </tr>
                  ))}
                  {data.products.length === 0 && <tr><td colSpan={3} className="p-8 text-center text-muted-foreground">محصولی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent></Card>
          )}

          {section === "earnings" && (
            <Card><CardContent className="p-0">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-start">سفارش</th><th className="p-3 text-start">محصول</th>
                  <th className="p-3 text-start">سهم شما</th><th className="p-3 text-start">وضعیت</th>
                  <th className="p-3 text-start">تاریخ</th>
                </tr></thead>
                <tbody>
                  {data.entitlements.map((e) => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="p-3 ltr-iso text-xs">{e.order.orderNo}</td>
                      <td className="p-3 text-xs">{e.product.nameFa}</td>
                      <td className="p-3 ltr-iso">{formatMoney(e.amountToman)}</td>
                      <td className="p-3"><StatusBadge family="entitlement" value={e.status} /></td>
                      <td className="p-3 text-xs">{formatJalali(e.createdAt)}</td>
                    </tr>
                  ))}
                  {data.entitlements.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">درآمدی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent></Card>
          )}

          {section === "payouts" && (
            <Card><CardContent className="p-0">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-start">شماره تسویه</th><th className="p-3 text-start">مبلغ</th>
                  <th className="p-3 text-start">وضعیت</th><th className="p-3 text-start">تاریخ</th>
                </tr></thead>
                <tbody>
                  {data.payouts.map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="p-3 ltr-iso text-xs">{p.payoutNo}</td>
                      <td className="p-3 ltr-iso">{formatMoney(p.amountToman)}</td>
                      <td className="p-3"><StatusBadge family="payout" value={p.status} /></td>
                      <td className="p-3 text-xs">{formatJalali(p.createdAt)}</td>
                    </tr>
                  ))}
                  {data.payouts.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">تسویه‌ای ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent></Card>
          )}

          {section === "ledger" && (
            <Card><CardContent className="p-0">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-3 text-start">تاریخ</th><th className="p-3 text-start">نوع</th>
                  <th className="p-3 text-start">مبلغ</th><th className="p-3 text-start">شرح</th>
                </tr></thead>
                <tbody>
                  {data.ledger.map((l) => (
                    <tr key={l.id} className="border-b last:border-0">
                      <td className="p-3 text-xs">{formatJalali(l.createdAt)}</td>
                      <td className="p-3 text-xs">{l.entryType === "earning" ? "درآمد" : l.entryType === "payout" ? "تسویه" : l.entryType === "reversal" ? "ابطال" : "تعدیل"}</td>
                      <td className={`p-3 ltr-iso ${l.amountToman >= 0 ? "text-state-success" : "text-destructive"}`}>{formatMoney(l.amountToman)}</td>
                      <td className="p-3 text-xs text-muted-foreground">{l.description ?? "—"}</td>
                    </tr>
                  ))}
                  {data.ledger.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">گردشی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent></Card>
          )}
        </div>
      </div>
    </div>
  );
}
