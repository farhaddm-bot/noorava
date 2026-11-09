import type { Metadata } from "next";
import Link from "next/link";
import { TransparencyPublicView } from "@/components/nec/finance/transparency-public";

export const metadata: Metadata = {
  title: "شفافیت مالی | موسسه خیریه نور احسان فاطمی",
  description: "گزارش‌های شفافیت مالی — فقط اطلاعات مصوب و تجمیعی؛ بدون دادهٔ شخصی",
};

export const dynamic = "force-dynamic";

/** Public transparency page (STAGE 5 §8) — published snapshot only. */
export default function TransparencyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-10" dir="rtl">
      <header className="mb-8 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          ← بازگشت به سایت
        </Link>
        <Link href="/donate" className="text-sm text-primary hover:underline">کمک مالی</Link>
      </header>

      <h1 className="text-2xl font-extrabold">شفافیت مالی</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        موسسهٔ خیریهٔ نور احسان فاطمی گزارش‌های مالی خود را به‌صورت دوره‌ای منتشر می‌کند.
        همهٔ ارقام از نسخهٔ تأییدشدهٔ صورتهای مالی استخراج می‌شود و هیچ‌گاه مشخصات فردی خیرین، همراهان نور یا شمارهٔ حساب‌های بانکی در آن قرار نمی‌گیرد.
      </p>

      <div className="mt-8">
        <TransparencyPublicView />
      </div>
    </main>
  );
}
