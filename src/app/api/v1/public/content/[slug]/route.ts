import { ok, route } from "@/lib/http";
import { errors } from "@/lib/errors";
import { publicContentBySlug } from "@/modules/cms/public-cms.service";

/** Public content detail — PUBLISHED only; unknown/unpublished slugs 404. */
export const GET = route(async (req, ctx) => {
  const { slug } = await ctx.params as { slug: string };
  const row = await publicContentBySlug(slug);
  if (!row) throw errors.notFound("Content not found");
  return ok(row, req);
});
