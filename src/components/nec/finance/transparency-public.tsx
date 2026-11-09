"use client";

/**
 * Public financial transparency view (STAGE 5 §8) — renders ONLY the approved,
 * published snapshot served by /api/v1/public/transparency. Private donor
 * details, beneficiary identities and bank numbers can never appear: the
 * payload is aggregate-only and re-scanned on the server before serving.
 */
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/money";
import { toFaDigits, formatJalali } from "@/lib/jalali";

interface PublicData {
  published: boolean;
  snapshotNo?: string;
  titleFa?: string;
  periodStart?: string;
  periodEnd?: string;
  publishedAt?: string | null;
  version?: number;
  data?: {
    meta?: { periodStart: string; periodEnd: string };
    donations?: { totalToman: number; count: number; recurringToman: number; recurringCount: number };
    expenses?: { supportDisbursedToman: number; supportDisbursementCount: number; otherExpensesToman: number; otherExpenseCount: number };
    campaigns?: { activeCount: number; completedCount: number; totalCollectedToman: number; topCampaigns: Array<{ titleFa: string; goalToman: number }> };
    cases?: { supportedCount: number; disbursedToman: number; disbursementCount: number };
    incomeExpense?: { totalIncomeToman: number; totalExpenseToman: number; netToman: number; restrictedFundsToman: number };
    store?: { revenueToman: number; paidOrders: number };
    transactions?: { donations: number; orders: number; disbursements: number };
    statements?: { totalIncomeToman: number; totalExpenseToman: number; totalAssetsToman: number; totalLiabilitiesToman: number; netAssetsToman: number };
    auditReports?: { count: number; reports: Array<{ titleFa: string; periodFa: string; url?: string }> };
  };
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4 text-center">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-extrabold ltr-iso">{value}</p>
      {hint && <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function TransparencyPublicView() {
  const [data, setData] = useState<PublicData | null>(null);

  useEffect(() => {
    fetch("/api/v1/public/transparency", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setData(j?.data ?? { published: false }))
      .catch(() => setData({ published: false }));
  }, []);

  if (!data) return <div className="py-16 text-center text-muted-foreground">در حال بارگذاری…</div>;

  if (!data.published) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center">
        <p className="text-lg font-extrabold">گزارش شفافیت مالی به‌زودی منتشر می‌شود</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          گزارش‌های مالی پس از طی فرایند اعتبارسنجی، بازبینی و تأیید رسمی از همین صفحه منتشر می‌شوند.
          تنها اطلاعات مصوب و غیرحساس — بدون هیچ دادهٔ شخصی خیرین، همراهان نور یا جزئیات حساب‌های بانکی — منتشر می‌گردد.
        </p>
      </div>
    );
  }

  const d = data.data!;
  return (
    <div className="space-y-6">
      <div className="rounded-xl border bg-card p-4 text-[12px] leading-relaxed text-muted-foreground">
        <p>
          گزارش شفافیت مالی <b>{data.titleFa}</b> — شمارهٔ <span className="ltr-iso">{data.snapshotNo}</span>
          {" "}· دورهٔ <span className="ltr-iso">{formatJalali(new Date(d.meta?.periodStart ?? data.periodStart!))}</span> تا <span className="ltr-iso">{formatJalali(new Date(d.meta?.periodEnd ?? data.periodEnd!))}</span>
          {" "}· نسخهٔ {toFaDigits(data.version ?? 1)}
        </p>
        <p className="mt-1">
          این گزارش از نسخهٔ تأییدشده و منتشرشدهٔ صورتهای مالی خوانده می‌شود؛ هیچ نام یا مشخصات فردی خیرین، همراهان نور یا شمارهٔ حساب‌های بانکی در آن درج نمی‌شود.
        </p>
      </div>

      {d.incomeExpense && (
        <section>
          <h2 className="mb-3 text-lg font-extrabold">خلاصهٔ درآمد و هزینه</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="درآمد کل" value={formatMoney(d.incomeExpense.totalIncomeToman)} />
            <Stat label="هزینهٔ کل" value={formatMoney(d.incomeExpense.totalExpenseToman)} />
            <Stat label="خالص" value={formatMoney(d.incomeExpense.netToman)} />
            <Stat label="وجوه مقیدشده (اهدافی)" value={formatMoney(d.incomeExpense.restrictedFundsToman)} hint="مصرف‌شده فقط برای هدف تعیین‌شده" />
          </div>
        </section>
      )}

      {d.donations && (
        <section>
          <h2 className="mb-3 text-lg font-extrabold">جمع کمک‌های مالی</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="جمع کمک‌های نقدی" value={formatMoney(d.donations.totalToman)} hint={`${toFaDigits(d.donations.count)} پرداخت تأییدشده`} />
            <Stat label="کمک‌های مستمر" value={formatMoney(d.donations.recurringToman)} hint={`${toFaDigits(d.donations.recurringCount)} پرداخت`} />
            {d.cases && <Stat label="پرداخت به پرونده‌ها" value={formatMoney(d.cases.disbursedToman)} hint={`${toFaDigits(d.cases.disbursementCount)} پرداخت حمایتی`} />}
            {d.cases && <Stat label="پرونده‌های تحت تأمین" value={toFaDigits(d.cases.supportedCount)} />}
          </div>
        </section>
      )}

      {d.campaigns && (
        <section>
          <h2 className="mb-3 text-lg font-extrabold">پیشرفت مالی کمپین‌ها</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="کمپین‌های فعال" value={toFaDigits(d.campaigns.activeCount)} />
            <Stat label="کمپین‌های تکمیل‌شده" value={toFaDigits(d.campaigns.completedCount)} />
            <Stat label="جمع تأمین کمپین‌ها" value={formatMoney(d.campaigns.totalCollectedToman)} />
          </div>
          {d.campaigns.topCampaigns.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              {d.campaigns.topCampaigns.map((c, i) => (
                <li key={i} className="flex justify-between rounded-lg border px-3 py-2">
                  <span>{c.titleFa}</span>
                  <span>هدف: <span className="ltr-iso">{formatMoney(c.goalToman)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {d.store && (
        <section>
          <h2 className="mb-3 text-lg font-extrabold">درآمد فروشگاه تولید همراهان نور</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label="درآمد فروش" value={formatMoney(d.store.revenueToman)} />
            <Stat label="سفارش‌های پرداخت‌شده" value={toFaDigits(d.store.paidOrders)} />
          </div>
        </section>
      )}

      {d.statements && (
        <section>
          <h2 className="mb-3 text-lg font-extrabold">صورتهای مالی خلاصه</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Stat label="جمع دارایی‌ها" value={formatMoney(d.statements.totalAssetsToman)} />
            <Stat label="جمع بدهی‌ها" value={formatMoney(d.statements.totalLiabilitiesToman)} />
            <Stat label="دارایی‌های خالص" value={formatMoney(d.statements.netAssetsToman)} />
            <Stat label="درآمد دوره" value={formatMoney(d.statements.totalIncomeToman)} />
            <Stat label="هزینهٔ دوره" value={formatMoney(d.statements.totalExpenseToman)} />
          </div>
        </section>
      )}

      {d.auditReports && d.auditReports.count > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-extrabold">گزارش‌های حسابرسی منتشرشده</h2>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {d.auditReports.reports.map((r, i) => (
              <li key={i} className="flex items-center justify-between rounded-lg border px-3 py-2">
                <span>
                  {r.titleFa} — {r.periodFa}
                </span>
                {r.url && (
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    مشاهده
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.transactions && (
        <section>
          <h2 className="mb-3 text-lg font-extrabold">تعداد تراکنش‌ها</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="پرداخت‌های کمک" value={toFaDigits(d.transactions.donations)} />
            <Stat label="سفارش‌های فروشگاه" value={toFaDigits(d.transactions.orders)} />
            <Stat label="پرداخت‌های حمایتی" value={toFaDigits(d.transactions.disbursements)} />
          </div>
        </section>
      )}
    </div>
  );
}
