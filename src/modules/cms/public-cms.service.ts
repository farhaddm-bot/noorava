/**
 * Public CMS reader (STAGE 6 §5) — the ONLY module the public site may use to
 * read CMS content. It exposes exclusively PUBLISHED pages, active FAQs/banners
 * /menus and PUBLISHED testimonials. Drafts, scheduled and archived content are
 * unreachable by construction. No personal data is included in any payload.
 */
import { db } from "@/lib/db";

export interface PublicContentQuery {
  kind?: string;
  take?: number;
}

export async function publicContentList(query: PublicContentQuery) {
  const kinds = query.kind ? [query.kind] : ["article", "news", "success_story"];
  const rows = await db.contentPage.findMany({
    where: { status: "published", kind: { in: kinds } },
    select: {
      id: true, slug: true, kind: true, titleFa: true, excerptFa: true,
      coverImagePath: true, pinned: true, publishedAt: true,
    },
    orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
    take: Math.min(query.take ?? 24, 50),
  });
  return rows;
}

export async function publicContentBySlug(slug: string) {
  const row = await db.contentPage.findFirst({
    where: { slug, status: "published" },
    select: {
      slug: true, kind: true, titleFa: true, excerptFa: true, bodyFa: true,
      coverImagePath: true, seoTitleFa: true, seoDescriptionFa: true, publishedAt: true,
    },
  });
  return row; // null → 404 at the route
}

export async function publicGenericPage(slug: string) {
  const row = await db.contentPage.findFirst({
    where: { slug, status: "published", kind: "page" },
    select: {
      slug: true, titleFa: true, bodyFa: true, seoTitleFa: true,
      seoDescriptionFa: true, publishedAt: true,
    },
  });
  return row;
}

export async function publicFaqs() {
  return db.faq.findMany({
    where: { isActive: true },
    select: { questionFa: true, answerFa: true, category: true },
    orderBy: [{ sortOrder: "asc" }],
  });
}

export async function publicBanners(placement?: string) {
  const now = new Date();
  const rows = await db.banner.findMany({
    where: {
      isActive: true,
      ...(placement ? { placement } : {}),
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
    select: { titleFa: true, subtitleFa: true, imagePath: true, link: true, placement: true },
    orderBy: [{ sortOrder: "asc" }],
  });
  return rows;
}

export async function publicMenu(key: string) {
  const menu = await db.navMenu.findUnique({
    where: { key },
    include: { items: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { labelFa: true, href: true } } },
  });
  return menu && menu.isActive ? { key: menu.key, titleFa: menu.titleFa, items: menu.items } : null;
}

export async function publicTestimonials() {
  return db.testimonial.findMany({
    where: { status: "published" },
    select: { authorNameFa: true, authorRoleFa: true, bodyFa: true, rating: true },
    orderBy: { updatedAt: "desc" },
    take: 12,
  });
}
