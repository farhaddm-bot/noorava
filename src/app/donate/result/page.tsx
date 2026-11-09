import type { Metadata } from "next";
import Link from "next/link";
import { ResultPoller } from "@/components/nec/donations/result-poller";

export const metadata: Metadata = { title: "نتیجه پرداخت" };

export default async function DonateResultPage({ searchParams }: { searchParams: Promise<{ authority?: string; state?: string }> }) {
  const sp = await searchParams;
  const authority = sp.authority ?? "";

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-16" dir="rtl">
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
        <h1 className="text-lg font-extrabold">نتیجه پرداخت</h1>
        {authority ? (
          <ResultPoller authority={authority} initialState={sp.state ?? "pending"} />
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">شناسهٔ تراکنش یافت نشد.</p>
        )}
        <div className="mt-6 flex justify-center gap-3 text-sm">
          <Link href="/donate" className="text-primary hover:underline">کمک مجدد</Link>
          <Link href="/account/donations" className="text-primary hover:underline">کمک‌های من</Link>
        </div>
      </div>
    </main>
  );
}
