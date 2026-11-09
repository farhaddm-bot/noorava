import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicGenericPage } from "@/modules/cms/public-cms.service";

// S7-C1: published generic pages are served fresh (publish/sweep do not revalidate).
export const dynamic = "force-dynamic";

interface Props { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const row = await publicGenericPage(slug);
  if (!row) return { title: "یافت نشد" };
  return { title: row.seoTitleFa ?? row.titleFa, description: row.seoDescriptionFa ?? undefined };
}

/** Public CMS page (about, …) — PUBLISHED pages only. */
export default async function CmsPage({ params }: Props) {
  const { slug } = await params;
  const row = await publicGenericPage(slug);
  if (!row) notFound();
  return (
    <div dir="rtl" className="mx-auto min-h-screen max-w-3xl px-4 py-10">
      <Link href="/" className="text-xs text-teal-700 hover:underline">← صفحهٔ اصلی</Link>
      <h1 className="mt-4 text-2xl font-extrabold">{row.titleFa}</h1>
      <article className="mt-6 whitespace-pre-line text-[15px] leading-8">{row.bodyFa}</article>
    </div>
  );
}
