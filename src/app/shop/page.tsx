import type { Metadata } from "next";
import Link from "next/link";
import { storefrontCategories, storefrontProducts } from "@/modules/shop/storefront.service";
import { PublicHeader, PublicFooter } from "@/components/nec/shop/public-header";
import { ShopCartBar } from "@/components/nec/shop/shop-catalog";

export const metadata: Metadata = { title: "فروشگاه دست‌ساز همراهان نور" };
export const dynamic = "force-dynamic";

/**
 * The real storefront (Stage 4) — server-rendered from the live catalog.
 * Integrates with the public website's visual language; the legacy simulated
 * shop section inside the frozen mirror stays untouched.
 */
export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1"));
  const [result, categories] = await Promise.all([
    storefrontProducts({
      q: sp.q, category: sp.category, kind: sp.kind,
      sort: (sp.sort as "newest" | "price_asc" | "price_desc" | "bestselling" | undefined) ?? "newest",
      page, pageSize: 12,
    }),
    storefrontCategories(),
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f7]">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        <div className="text-center">
          <span className="inline-block rounded-full bg-teal-50 px-4 py-1 text-xs font-bold text-teal-800">فروشگاه دست‌ساز</span>
          <h1 className="mt-3 text-2xl font-extrabold text-teal-950 md:text-3xl">هر محصول، یک پروندهٔ زندگی</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {result.total > 0 ? `${toFa(result.total)} محصول دست‌ساز از همراهان نور` : "فروشگاه در حال آماده‌سازی است — به‌زودی محصولات دست‌ساز همراهان نور اینجا نمایش داده می‌شود."}
          </p>
        </div>

        <form className="mx-auto mt-6 flex max-w-xl gap-2" action="/shop">
          <input
            name="q" defaultValue={sp.q ?? ""}
            placeholder="جستجوی محصول…"
            className="w-full rounded-xl border bg-white px-4 py-2.5 text-sm outline-none focus:border-teal-600"
          />
          {sp.category && <input type="hidden" name="category" value={sp.category} />}
          <button className="rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800">جستجو</button>
        </form>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <CategoryChip label="همه" href={shopUrl({ q: sp.q, sort: sp.sort })} active={!sp.category} />
          {categories.filter((c) => c.count > 0).map((c) => (
            <CategoryChip key={c.slug} label={`${c.nameFa} (${c.count})`} href={shopUrl({ category: c.slug, q: sp.q, sort: sp.sort })} active={sp.category === c.slug} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs">
          {[
            ["newest", "جدیدترین"], ["bestselling", "پرفروش‌ترین"], ["price_asc", "ارزان‌ترین"], ["price_desc", "گران‌ترین"],
          ].map(([k, label]) => (
            <Link key={k} href={shopUrl({ sort: k, category: sp.category, q: sp.q })}
              className={`rounded-full px-3 py-1 ${sp.sort === k || (!sp.sort && k === "newest") ? "bg-teal-700 text-white" : "bg-white text-muted-foreground hover:text-primary"}`}>
              {label}
            </Link>
          ))}
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {result.rows.map((p) => (
            <Link key={p.id} href={`/shop/${p.slug}`} className="group overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md">
              <div className="relative aspect-square overflow-hidden bg-muted">
                {p.images[0] ? (
                   
                  <img src={p.images[0]} alt={p.nameFa} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy" />
                ) : (
                  <div className="flex h-full items-center justify-center text-3xl">🎁</div>
                )}
                {!p.inStock && p.trackInventory && (
                  <span className="absolute end-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">ناموجود</span>
                )}
                {p.kind === "made_to_order" && (
                  <span className="absolute end-2 top-2 rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">سفارشی</span>
                )}
              </div>
              <div className="space-y-1 p-3">
                <p className="truncate text-sm font-bold text-slate-800">{p.nameFa}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {p.producerFirstName ? `دست‌ساز ${p.producerFirstName}` : "کارگاه همراهان نور"}
                  {p.workshopName ? ` · ${p.workshopName}` : ""}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-sm font-extrabold text-teal-800">{fa(p.priceToman)} تومان</span>
                  {(p.soldCount ?? 0) > 0 && <span className="text-[10px] text-muted-foreground">{toFa(p.soldCount)} فروش</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>

        {result.rows.length === 0 && (
          <div className="py-16 text-center text-muted-foreground">محصولی با این مشخصات یافت نشد.</div>
        )}

        {result.total > page * 12 && (
          <div className="mt-8 flex justify-center">
            <Link href={shopUrl({ ...sp, page: String(page + 1) })} className="rounded-xl border bg-white px-6 py-2.5 text-sm font-bold text-teal-800 hover:bg-teal-50">
              نمایش ۱۲ محصول بیشتر
            </Link>
          </div>
        )}
      </main>
      <ShopCartBar />
      <PublicFooter />
    </div>
  );
}

function CategoryChip({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <Link href={href} className={`rounded-full px-4 py-1.5 text-xs font-bold ${active ? "bg-teal-700 text-white" : "bg-white text-teal-800 hover:bg-teal-50"}`}>
      {label}
    </Link>
  );
}

function shopUrl(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const qs = sp.toString();
  return `/shop${qs ? `?${qs}` : ""}`;
}

function fa(n: number): string {
  return n.toLocaleString("fa-IR");
}
function toFa(n: number): string {
  return n.toLocaleString("fa-IR");
}
