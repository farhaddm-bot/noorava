import { ok, route } from "@/lib/http";
import { storefrontProducts } from "@/modules/shop/storefront.service";

/** Public storefront catalog — published products only. */
export const GET = route(async (req) => {
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(48, Math.max(4, Number(sp.get("pageSize") ?? 12)));
  const result = await storefrontProducts({
    q: sp.get("q") ?? undefined,
    category: sp.get("category") ?? undefined,
    kind: sp.get("kind") ?? undefined,
    minPrice: sp.get("minPrice") ? Number(sp.get("minPrice")) : undefined,
    maxPrice: sp.get("maxPrice") ? Number(sp.get("maxPrice")) : undefined,
    sort: (sp.get("sort") as "newest" | "price_asc" | "price_desc" | "bestselling" | null) ?? "newest",
    page, pageSize,
  });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});
