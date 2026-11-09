import type { Metadata } from "next";
import Link from "next/link";
import { publicContentList, publicMenu } from "@/modules/cms/public-cms.service";

// S7-C1: CMS-managed content must appear immediately after publish — render
// dynamically instead of caching a build-time snapshot (mirrors /donate, /shop).
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "مقالات و اخبار | نور احسان فاطمی" };

/** Public articles/news/success-stories index — PUBLISHED only (STAGE 6 §5). */
export default async function ArticlesPage() {
  const [items, menu] = await Promise.all([publicContentList({ take: 30 }), publicMenu("public_main")]);
  const KIND_FA: Record<string, string> = { article: "مقاله", news: "خبر", success_story: "روایت موفقیت" };
  return (
    <div dir="rtl" className="mx-auto min-h-screen max-w-3xl px-4 py-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <Link href="/" className="text-lg font-extrabold text-teal-800">موسسه خیریه نور احسان فاطمی</Link>
        <nav className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          {menu?.items.map((i) => <Link key={i.href} href={i.href} className="hover:text-teal-700">{i.labelFa}</Link>)}
        </nav>
      </header>
      <h1 className="mb-6 text-2xl font-extrabold">مقالات، اخبار و روایت‌ها</h1>
      <div className="space-y-4">
        {items.map((it) => (
          <Link key={it.slug} href={`/articles/${it.slug}`} className="block rounded-xl border p-4 transition-colors hover:bg-muted/40">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full bg-teal-50 px-2 py-0.5 font-bold text-teal-800">{KIND_FA[it.kind] ?? it.kind}</span>
              {it.pinned && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">مهم</span>}
            </div>
            <h2 className="mt-2 text-lg font-extrabold text-teal-900">{it.titleFa}</h2>
            {it.excerptFa && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{it.excerptFa}</p>}
          </Link>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">مطلبی منتشر نشده است.</p>}
      </div>
    </div>
  );
}
