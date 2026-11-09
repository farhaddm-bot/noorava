import { ok, route } from "@/lib/http";
import { publicBanners, publicContentList, publicFaqs, publicMenu, publicTestimonials } from "@/modules/cms/public-cms.service";

/**
 * PUBLIC CMS API (STAGE 6 §5) — published content ONLY. No auth required;
 * no personal data; drafts/archived are unreachable by construction (D-031).
 */
export const GET = route(async (req) => {
  const sp = new URL(req.url).searchParams;
  const kind = sp.get("kind") ?? undefined;
  const [items, faqs, banners, menu, testimonials] = await Promise.all([
    kind ? publicContentList({ kind }) : publicContentList({}),
    publicFaqs(),
    publicBanners(sp.get("placement") ?? undefined),
    publicMenu("public_main"),
    publicTestimonials(),
  ]);
  return ok({ items, faqs, banners, menu, testimonials }, req);
});
