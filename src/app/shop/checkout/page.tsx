import type { Metadata } from "next";
import { PublicHeader, PublicFooter } from "@/components/nec/shop/public-header";
import { listShippingMethods } from "@/modules/shop/shipping.service";
import { CheckoutClient } from "@/components/nec/shop/checkout-form";

export const metadata: Metadata = { title: "تسویه حساب" };
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const methods = (await listShippingMethods(true)).map((m) => ({
    code: m.code, nameFa: m.nameFa, baseCostToman: m.baseCostToman, freeOverToman: m.freeOverToman ?? null,
  }));
  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f7]">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
        <h1 className="mb-6 text-2xl font-extrabold text-teal-950">تسویه حساب</h1>
        <CheckoutClient methods={methods} />
      </main>
      <PublicFooter />
    </div>
  );
}
