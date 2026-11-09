import type { Metadata } from "next";
import { PublicHeader, PublicFooter } from "@/components/nec/shop/public-header";
import { OrderTrackClient } from "@/components/nec/shop/order-track";
import { fa } from "@/components/nec/shop/format";

export const metadata: Metadata = { title: "پیگیری سفارش" };
export const dynamic = "force-dynamic";

/** Order confirmation / tracking. Server renders the fresh-order banner; the
 *  client component fetches details only with the order's phone (privacy). */
export default async function OrderTrackPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNo: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { orderNo } = await params;
  const sp = await searchParams;
  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f7]">
      <PublicHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
        <div className="rounded-2xl border bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-teal-50 text-2xl">🧾</div>
          <h1 className="text-xl font-extrabold text-teal-950">سفارش {fa(0) === "۰" ? "" : ""}<span className="ltr-iso">{orderNo}</span></h1>
          {sp.paid === "1" ? (
            <p className="mt-2 text-sm text-state-success">پرداخت شما تأیید شد و سفارش وارد مرحلهٔ پردازش شد. 🎉</p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">برای مشاهدهٔ وضعیت، شماره موبایل سفارش را وارد کنید.</p>
          )}
        </div>
        <OrderTrackClient orderNo={orderNo} />
      </main>
      <PublicFooter />
    </div>
  );
}
