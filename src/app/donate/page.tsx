import type { Metadata } from "next";
import Link from "next/link";
import { listPublicCampaigns, campaignSupporters } from "@/modules/donations/campaigns.service";
import { DonateForm, CampaignCard } from "@/components/nec/donations/donate-form";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = {
  title: "کمک مالی | موسسه خیریه نور احسان فاطمی",
  description: "کمک آنلاین به خانوارهای تحت حمایت — عمومی، کمپین و کمک مستمر",
};

export const dynamic = "force-dynamic";

export default async function DonatePage() {
  const campaigns = await listPublicCampaigns();
  const supporters = campaigns[0] ? await campaignSupporters(campaigns[0].id) : [];

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-10" dir="rtl">
      <header className="mb-8 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          ← بازگشت به سایت
        </Link>
        <Link href="/login" className="text-sm text-primary hover:underline">ورود به حساب</Link>
      </header>

      <h1 className="text-2xl font-extrabold">کمک مالی به خانوارهای نور</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        پرداخت از طریق درگاه امن انجام می‌شود و تنها پس از تأیید رسمی درگاه، رسید صادر و کمک شما ثبت می‌گردد.
        کمک می‌توانید ناشناس باشد — نام شما در فهرست عمومی حامیان نمایش داده نمی‌شود.
      </p>

      <div className="mt-8">
        <DonateForm campaigns={campaigns} />
      </div>

      {campaigns.length > 0 && (
        <section className="mt-12">
          <h2 className="text-lg font-bold">کمپین‌های فعال</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {campaigns.map((c) => (
              <CampaignCard key={c.id} campaign={c} />
            ))}
          </div>
          {supporters.length > 0 && (
            <div className="mt-6 rounded-xl border bg-card p-4">
              <h3 className="text-sm font-bold">حامیان اخیر {campaigns[0].titleFa}</h3>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {supporters.map((s, i) => (
                  <li key={i} className="flex items-center justify-between">
                    <span>{s.label}</span>
                    <span className="ltr-iso">{formatMoney(s.amountToman)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <footer className="mt-12 rounded-xl bg-muted/60 p-4 text-xs leading-relaxed text-muted-foreground">
        موسسه خیریه نور احسان فاطمی — کمک‌های پولی پس از تأیید درگاه به دفتر تأمین مالی منتقل و شفاف گزارش می‌شوند.
        برای کمک‌های غیرنقدی با شماره 09382212197 تماس بگیرید.
      </footer>
    </main>
  );
}
