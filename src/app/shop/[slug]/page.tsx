import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { storefrontProduct } from "@/modules/shop/storefront.service";
import { PublicHeader, PublicFooter } from "@/components/nec/shop/public-header";
import { AddToCart } from "@/components/nec/shop/add-to-cart";
import { ShopCartBar } from "@/components/nec/shop/shop-catalog";
import { fa } from "@/components/nec/shop/format";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await storefrontProduct(slug).catch(() => null);
  if (!p) notFound();
  const specs = (p.specs ?? []) as Array<{ key: string; value: string }>;
  const bulk = (p.bulkPricing ?? []) as Array<{ minQty: number; unitPriceToman: number }>;

  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f7]">
      <PublicHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <nav className="mb-4 text-xs text-muted-foreground">
          <Link href="/shop" className="hover:text-primary">فروشگاه</Link>
          {" / "}
          <Link href={`/shop?category=${p.category.slug}`} className="hover:text-primary">{p.category.nameFa}</Link>
        </nav>

        <div className="grid gap-8 md:grid-cols-2">
          <div className="space-y-3">
            <div className="aspect-square overflow-hidden rounded-2xl border bg-white">
              {p.images[0] ? (
                 
                <img src={p.images[0]} alt={p.nameFa} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-6xl">🎁</div>
              )}
            </div>
            {p.images.length > 1 && (
              <div className="grid grid-cols-4 gap-2">
                {p.images.slice(1, 5).map((img) => (
                  <div key={img} className="aspect-square overflow-hidden rounded-lg border bg-white">
                    { }
                    <img src={img} alt={p.nameFa} className="h-full w-full object-cover" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-teal-950">{p.nameFa}</h1>
              <p className="mt-1 text-xs text-muted-foreground ltr-iso">{p.sku} · {p.category.nameFa}</p>
            </div>
            {p.producerName && (
              <div className="rounded-xl bg-teal-50 p-4 text-sm">
                <p className="font-bold text-teal-900">دست‌ساز از {p.producerName}</p>
                {p.producer?.workshop?.nameFa && <p className="mt-0.5 text-xs text-teal-800/80">{p.producer.workshop.nameFa}</p>}
                {p.storyFa && <p className="mt-2 leading-6 text-teal-950/90">{p.storyFa}</p>}
              </div>
            )}
            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-extrabold text-teal-800">{fa(p.priceToman)} تومان</span>
              {(p.soldCount ?? 0) > 0 && <span className="text-xs text-muted-foreground">{fa(p.soldCount)} فروش</span>}
            </div>
            {bulk.length > 0 && (
              <div className="rounded-xl border bg-white p-3 text-xs text-muted-foreground">
                خرید عمده: {bulk.map((b) => `${fa(b.minQty)} عددی ${fa(b.unitPriceToman)} تومان`).join(" · ")}
              </div>
            )}
            <AddToCart productId={p.id} name={p.nameFa} price={p.priceToman} inStock={p.inStock} stockQty={p.stockQty} />
            {p.kind === "made_to_order" && p.leadTimeDays && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">این محصول سفارشی ساخته می‌شود؛ مهلت تولید حدود {fa(p.leadTimeDays)} روز کاری است.</p>
            )}
            {p.descriptionFa && <p className="text-sm leading-7 text-slate-700">{p.descriptionFa}</p>}
            {specs.length > 0 && (
              <div className="rounded-xl border bg-white p-4">
                <p className="mb-2 text-sm font-bold">مشخصات</p>
                <dl className="space-y-1 text-xs">
                  {specs.map((s) => (
                    <div key={s.key} className="flex justify-between"><dt className="text-muted-foreground">{s.key}</dt><dd className="font-medium">{s.value}</dd></div>
                  ))}
                </dl>
              </div>
            )}
            {p.shippingNotes && <p className="text-xs text-muted-foreground">ارسال: {p.shippingNotes}</p>}
          </div>
        </div>
      </main>
      <ShopCartBar />
      <PublicFooter />
    </div>
  );
}
