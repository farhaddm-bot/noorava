/**
 * Public storefront read models (owner STAGE 4 §6 — "integrate with the
 * existing public website"). Powers the /shop app pages; published products
 * only, with privacy-safe producer attribution (first name + workshop).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";

export interface StorefrontQuery {
  q?: string;
  category?: string; // slug
  kind?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: "newest" | "price_asc" | "price_desc" | "bestselling";
  page: number;
  pageSize: number;
}

export async function storefrontProducts(query: StorefrontQuery) {
  const category = query.category
    ? await db.productCategory.findUnique({ where: { slug: query.category } })
    : null;
  const where = {
    deletedAt: null,
    status: "published",
    ...(category ? { categoryId: category.id } : {}),
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.minPrice !== undefined || query.maxPrice !== undefined
      ? { priceToman: { ...(query.minPrice ? { gte: query.minPrice } : {}), ...(query.maxPrice ? { lte: query.maxPrice } : {}) } }
      : {}),
    ...(query.q ? { OR: [{ nameFa: { contains: query.q } }, { descriptionFa: { contains: query.q } }, { storyFa: { contains: query.q } }] } : {}),
  };
  const orderBy =
    query.sort === "price_asc" ? { priceToman: "asc" as const }
    : query.sort === "price_desc" ? { priceToman: "desc" as const }
    : { createdAt: "desc" as const };

  const [rows, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true, slug: true, nameFa: true, sku: true, priceToman: true, compareAtPriceToman: true,
        kind: true, imagesJson: true, leadTimeDays: true, trackInventory: true,
        category: { select: { nameFa: true, slug: true } },
        producer: { select: { person: { select: { firstName: true } }, workshop: { select: { nameFa: true } } } },
      },
    }),
    db.product.count({ where }),
  ]);

  // Availability from inventory + sales counts for "bestselling" ordering.
  const productIds = rows.map((r) => r.id);
  const [stockRows, soldRows] = await Promise.all([
    productIds.length ? db.inventoryItem.findMany({ where: { productId: { in: productIds }, deletedAt: null }, include: { balances: true } }) : [],
    productIds.length ? db.orderItem.groupBy({ by: ["productId"], where: { productId: { in: productIds }, order: { status: { in: ["paid", "processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed"] } } }, _sum: { quantity: true } }) : [],
  ]);
  const stockByProduct = new Map<string, number>();
  for (const item of stockRows) {
    stockByProduct.set(item.productId!, (stockByProduct.get(item.productId!) ?? 0) + item.balances.reduce((s, b) => s + b.qtyOnHand, 0));
  }
  const soldByProduct = new Map(soldRows.map((s): [string | null, number] => [s.productId, s._sum.quantity ?? 0]));
  let mapped = rows.map((r) => ({
    ...r,
    images: safeParseArray(r.imagesJson),
    producerFirstName: r.producer?.person.firstName ?? null,
    workshopName: r.producer?.workshop?.nameFa ?? null,
    producer: undefined,
    stockQty: r.trackInventory ? (stockByProduct.get(r.id) ?? 0) : null,
    inStock: r.trackInventory ? (stockByProduct.get(r.id) ?? 0) > 0 : true,
    soldCount: soldByProduct.get(r.id) ?? 0,
  }));
  if (query.sort === "bestselling") {
    mapped = [...mapped].sort((a, b) => b.soldCount - a.soldCount);
  }
  return { rows: mapped, total };
}

function safeParseArray(json: string | null): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export async function storefrontProduct(slug: string) {
  const product = await db.product.findUnique({
    where: { slug },
    include: {
      category: { select: { nameFa: true, slug: true } },
      producer: {
        select: {
          producerNo: true,
          person: { select: { firstName: true, lastName: true } },
          workshop: { select: { nameFa: true } },
        },
      },
      variants: { where: { isActive: true }, select: { id: true, nameFa: true, sku: true, priceDeltaToman: true } },
      bundleComponents: { include: { component: { select: { slug: true, nameFa: true, priceToman: true, imagesJson: true } } } },
    },
  });
  if (!product || product.deletedAt || product.status !== "published") {
    throw errors.notFound("Product not found");
  }
  const invItem = product.trackInventory
    ? await db.inventoryItem.findFirst({ where: { productId: product.id, kind: "finished_good", deletedAt: null }, include: { balances: true } })
    : null;
  const stockQty = invItem ? invItem.balances.reduce((s, b) => s + b.qtyOnHand, 0) : null;
  const soldAgg = await db.orderItem.aggregate({
    where: { productId: product.id, order: { status: { in: ["paid", "processing", "preparing", "ready_to_ship", "shipped", "delivered", "completed"] } } },
    _sum: { quantity: true },
  });
  const parseJson = <T,>(json: string | null): T[] => {
    if (!json) return [];
    try { const v = JSON.parse(json); return Array.isArray(v) ? v as T[] : []; } catch { return []; }
  };
  return {
    ...product,
    images: safeParseArray(product.imagesJson),
    specs: parseJson<{ key: string; value: string }>(product.specsJson),
    bulkPricing: parseJson<{ minQty: number; unitPriceToman: number }>(product.bulkPricingJson),
    imagesJson: undefined,
    specsJson: undefined,
    bulkPricingJson: undefined,
    stockQty,
    inStock: product.trackInventory ? (stockQty ?? 0) > 0 : true,
    soldCount: soldAgg._sum.quantity ?? 0,
    producerName: product.producer ? `${product.producer.person.firstName} ${product.producer.person.lastName}` : null,
  };
}

export async function storefrontCategories() {
  const rows = await db.productCategory.findMany({
    where: { deletedAt: null, isActive: true },
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { products: { where: { status: "published", deletedAt: null } } } } },
  });
  return rows.map((c) => ({ nameFa: c.nameFa, slug: c.slug, count: c._count.products }));
}
