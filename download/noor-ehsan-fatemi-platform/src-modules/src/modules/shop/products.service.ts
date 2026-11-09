/**
 * Product catalog management (owner STAGE 4 §4).
 *
 * Product kinds: physical | handmade | made_to_order | limited_stock.
 * Publication is SoD-guarded (publisher ≠ last editor; RBAC product.publish).
 * Images are app-owned public uploads under /uploads/products (magic-byte
 * sniffed — never the mirror's asset families). Variants, bundles and bulk
 * pricing tiers are supported.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextProductNo } from "@/modules/codes";
import { savePublicImage, readPublicImage } from "@/modules/documents/storage";
import { PRODUCT_KINDS, PRODUCT_STATUSES } from "./validators";

export interface ProductInput {
  nameFa: string;
  slug?: string;
  sku?: string;
  descriptionFa?: string;
  storyFa?: string;
  categoryId: string;
  kind?: string;
  producerId?: string;
  workOrderId?: string;
  priceToman: number;
  compareAtPriceToman?: number;
  costToman?: number;
  weightGrams?: number;
  dimensions?: { lengthCm?: number; widthCm?: number; heightCm?: number };
  shippingNotes?: string;
  specs?: Array<{ key: string; value: string }>;
  images?: string[];
  variants?: Array<{ nameFa: string; sku: string; priceDeltaToman?: number; weightGrams?: number }>;
  bundleComponentIds?: Array<{ productId: string; quantity: number }>;
  bulkPricing?: Array<{ minQty: number; unitPriceToman: number }>;
  leadTimeDays?: number;
}

function slugify(name: string): string {
  return name
    .trim()
    .replace(/[\s\u200c]+/g, "-")
    .replace(/[^\p{L}\p{N}-]/gu, "")
    .toLowerCase()
    .slice(0, 80) || `p-${Date.now()}`;
}

export async function createProduct(input: ProductInput, actor: { userId: string }, meta: RequestMeta) {
  const category = await db.productCategory.findUnique({ where: { id: input.categoryId } });
  if (!category || category.deletedAt || !category.isActive) throw errors.notFound("Category not found");
  if (!Number.isInteger(input.priceToman) || input.priceToman < 0) throw errors.validationFa("Price must be a non-negative integer", "قیمت باید عدد صحیح نامنفی باشد.");
  const kind = input.kind ?? "physical";
  if (!PRODUCT_KINDS.includes(kind as never)) throw errors.validation("Unknown product kind");
  if (input.producerId) {
    const p = await db.producer.findUnique({ where: { id: input.producerId } });
    if (!p || p.deletedAt) throw errors.notFound("Producer not found");
  }
  const slug = input.slug?.trim() || slugify(input.nameFa);
  const slugTaken = await db.product.findUnique({ where: { slug } });
  if (slugTaken) throw errors.conflict("Slug already exists", "این نامک قبلاً استفاده شده است.");
  const sku = input.sku?.trim() || `SKU-${Date.now().toString(36).toUpperCase()}`;
  if (await db.product.findUnique({ where: { sku } })) throw errors.conflict("SKU already exists", "این کد کالا قبلاً ثبت شده است.");

  const product = await db.product.create({
    data: {
      productNo: await nextProductNo(),
      nameFa: input.nameFa,
      slug,
      sku,
      descriptionFa: input.descriptionFa,
      storyFa: input.storyFa,
      categoryId: input.categoryId,
      kind,
      producerId: input.producerId,
      workOrderId: input.workOrderId,
      priceToman: input.priceToman,
      compareAtPriceToman: input.compareAtPriceToman,
      costToman: input.costToman ?? 0,
      weightGrams: input.weightGrams,
      dimensionsJson: input.dimensions ? JSON.stringify(input.dimensions) : null,
      shippingNotes: input.shippingNotes,
      specsJson: input.specs?.length ? JSON.stringify(input.specs) : null,
      imagesJson: input.images?.length ? JSON.stringify(input.images) : null,
      bulkPricingJson: input.bulkPricing?.length ? JSON.stringify(input.bulkPricing) : null,
      trackInventory: kind !== "made_to_order",
      leadTimeDays: kind === "made_to_order" ? (input.leadTimeDays ?? 10) : null,
      status: "draft",
      createdById: actor.userId,
      updatedById: actor.userId,
      variants: input.variants?.length
        ? { create: input.variants.map((v) => ({ sku: v.sku, nameFa: v.nameFa, priceDeltaToman: v.priceDeltaToman ?? 0, weightGrams: v.weightGrams })) }
        : undefined,
      bundleComponents: input.bundleComponentIds?.length
        ? { create: input.bundleComponentIds.map((b) => ({ componentProductId: b.productId, quantity: b.quantity })) }
        : undefined,
    },
  });
  await audit({ actorUserId: actor.userId, action: "product.created", entityType: "Product", entityId: product.id, after: { productNo: product.productNo, sku, kind }, requestId: meta.requestId, ip: meta.ip });
  return product;
}

export async function updateProduct(id: string, input: Partial<ProductInput>, actor: { userId: string }, meta: RequestMeta) {
  const product = await db.product.findUnique({ where: { id }, include: { variants: true } });
  if (!product || product.deletedAt) throw errors.notFound("Product not found");
  if (input.categoryId) {
    const category = await db.productCategory.findUnique({ where: { id: input.categoryId } });
    if (!category || category.deletedAt) throw errors.notFound("Category not found");
  }
  if (input.priceToman !== undefined && (!Number.isInteger(input.priceToman) || input.priceToman < 0)) {
    throw errors.validationFa("Price must be a non-negative integer", "قیمت باید عدد صحیح نامنفی باشد.");
  }
  const before = { priceToman: product.priceToman, status: product.status, nameFa: product.nameFa };
  const updated = await db.product.update({
    where: { id },
    data: {
      nameFa: input.nameFa ?? undefined,
      descriptionFa: input.descriptionFa ?? undefined,
      storyFa: input.storyFa ?? undefined,
      categoryId: input.categoryId ?? undefined,
      kind: input.kind ?? undefined,
      producerId: input.producerId ?? undefined,
      priceToman: input.priceToman ?? undefined,
      compareAtPriceToman: input.compareAtPriceToman ?? undefined,
      costToman: input.costToman ?? undefined,
      weightGrams: input.weightGrams ?? undefined,
      dimensionsJson: input.dimensions ? JSON.stringify(input.dimensions) : undefined,
      shippingNotes: input.shippingNotes ?? undefined,
      specsJson: input.specs ? JSON.stringify(input.specs) : undefined,
      imagesJson: input.images ? JSON.stringify(input.images) : undefined,
      bulkPricingJson: input.bulkPricing ? JSON.stringify(input.bulkPricing) : undefined,
      leadTimeDays: input.leadTimeDays ?? undefined,
      updatedById: actor.userId,
      version: { increment: 1 },
    },
  });
  // Variant sync: replace set when provided.
  if (input.variants) {
    const keep = new Set(input.variants.map((v) => v.sku));
    for (const v of product.variants) {
      if (!keep.has(v.sku)) await db.productVariant.update({ where: { id: v.id }, data: { isActive: false, deletedAt: new Date() } });
    }
    for (const v of input.variants) {
      await db.productVariant.upsert({
        where: { sku: v.sku },
        create: { productId: id, sku: v.sku, nameFa: v.nameFa, priceDeltaToman: v.priceDeltaToman ?? 0, weightGrams: v.weightGrams },
        update: { nameFa: v.nameFa, priceDeltaToman: v.priceDeltaToman ?? 0, weightGrams: v.weightGrams, isActive: true, deletedAt: null },
      });
    }
  }
  if (input.bundleComponentIds) {
    await db.productBundleComponent.deleteMany({ where: { bundleProductId: id } });
    for (const b of input.bundleComponentIds) {
      await db.productBundleComponent.create({ data: { bundleProductId: id, componentProductId: b.productId, quantity: b.quantity } });
    }
  }
  await audit({ actorUserId: actor.userId, action: "product.updated", entityType: "Product", entityId: id, before, after: { priceToman: updated.priceToman, status: updated.status }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

/** Publication — SoD: the publisher must not be the last editor (RBAC §6). */
export async function publishProduct(id: string, actor: { userId: string }, meta: RequestMeta) {
  const product = await db.product.findUnique({ where: { id } });
  if (!product || product.deletedAt) throw errors.notFound("Product not found");
  if (product.status === "published") throw errors.conflict("Product already published", "این محصول قبلاً منتشر شده است.");
  // SoD (RBAC §6): the last editor (or creator, when nobody edited since) may
  // not publish — publication is a second-person decision.
  const lastEditor = product.updatedById ?? product.createdById;
  if (lastEditor && lastEditor === actor.userId) {
    throw errors.business("SoD: the last editor cannot publish this product", "تفکیک وظایف: آخرین ویرایشگر نمی‌تواند محصول را منتشر کند.");
  }
  const updated = await db.product.update({
    where: { id },
    data: { status: "published", publishedAt: new Date(), publishedById: actor.userId, updatedById: actor.userId, version: { increment: 1 } },
  });
  await audit({ actorUserId: actor.userId, action: "product.published", entityType: "Product", entityId: id, before: { status: product.status }, after: { status: "published" }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function archiveProduct(id: string, actor: { userId: string }, meta: RequestMeta) {
  const product = await db.product.findUnique({ where: { id } });
  if (!product || product.deletedAt) throw errors.notFound("Product not found");
  const updated = await db.product.update({ where: { id }, data: { status: "archived", version: { increment: 1 } } });
  await audit({ actorUserId: actor.userId, action: "product.archived", entityType: "Product", entityId: id, before: { status: product.status }, requestId: meta.requestId, ip: meta.ip });
  void PRODUCT_STATUSES;
  return updated;
}

export async function listProducts(params: { q?: string; categoryId?: string; status?: string; producerId?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.producerId ? { producerId: params.producerId } : {}),
    ...(params.q ? { OR: [{ nameFa: { contains: params.q } }, { sku: { contains: params.q } }, { productNo: { contains: params.q } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        category: { select: { id: true, nameFa: true, slug: true } },
        producer: { include: { person: { select: { firstName: true, lastName: true } } } },
        variants: { where: { isActive: true } },
      },
    }),
    db.product.count({ where }),
  ]);
  // Attach live availability from inventory (finished goods, tracked products).
  const productIds = rows.filter((r) => r.trackInventory).map((r) => r.id);
  const stockRows = productIds.length
    ? await db.inventoryItem.findMany({ where: { productId: { in: productIds }, deletedAt: null }, include: { balances: true } })
    : [];
  const stockByProduct = new Map<string, number>();
  for (const item of stockRows) {
    const cur = stockByProduct.get(item.productId!) ?? 0;
    stockByProduct.set(item.productId!, cur + item.balances.reduce((s, b) => s + b.qtyOnHand, 0));
  }
  return {
    rows: rows.map((r) => ({ ...r, stockQty: r.trackInventory ? (stockByProduct.get(r.id) ?? 0) : null })),
    total,
  };
}

export async function getProduct(id: string) {
  const product = await db.product.findUnique({
    where: { id },
    include: {
      category: true,
      producer: { include: { person: { select: { firstName: true, lastName: true, phone: true } } } },
      variants: { where: { isActive: true } },
      bundleComponents: { include: { component: { select: { id: true, nameFa: true, sku: true, priceToman: true } } } },
    },
  });
  if (!product || product.deletedAt) throw errors.notFound("Product not found");
  return product;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export async function createCategory(input: { nameFa: string; slug?: string; description?: string; sortOrder?: number }, actor: { userId: string }, meta: RequestMeta) {
  const slug = input.slug?.trim() || slugify(input.nameFa);
  if (await db.productCategory.findUnique({ where: { slug } })) {
    throw errors.conflict("Category slug exists", "این نامک دسته قبلاً ثبت شده است.");
  }
  const category = await db.productCategory.create({
    data: { nameFa: input.nameFa, slug, description: input.description, sortOrder: input.sortOrder ?? 100, createdById: actor.userId },
  });
  await audit({ actorUserId: actor.userId, action: "product.category_created", entityType: "ProductCategory", entityId: category.id, after: { slug }, requestId: meta.requestId, ip: meta.ip });
  return category;
}

export async function updateCategory(id: string, input: { nameFa?: string; description?: string; sortOrder?: number; isActive?: boolean }, actor: { userId: string }, meta: RequestMeta) {
  const category = await db.productCategory.findUnique({ where: { id } });
  if (!category || category.deletedAt) throw errors.notFound("Category not found");
  const updated = await db.productCategory.update({
    where: { id },
    data: { nameFa: input.nameFa ?? undefined, description: input.description ?? undefined, sortOrder: input.sortOrder ?? undefined, isActive: input.isActive ?? undefined },
  });
  await audit({ actorUserId: actor.userId, action: "product.category_updated", entityType: "ProductCategory", entityId: id, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function listCategories() {
  return db.productCategory.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }],
    include: { _count: { select: { products: true } } },
  });
}

// ---------------------------------------------------------------------------
// Product images (public bucket under /uploads/products)
// ---------------------------------------------------------------------------
export async function uploadProductImage(productId: string, file: File, actor: { userId: string }, meta: RequestMeta) {
  const product = await db.product.findUnique({ where: { id: productId } });
  if (!product || product.deletedAt) throw errors.notFound("Product not found");
  const saved = await savePublicImage(file, "products");
  const images = JSON.parse(product.imagesJson ?? "[]") as string[];
  images.push(saved.storagePath);
  await db.product.update({ where: { id: productId }, data: { imagesJson: JSON.stringify(images), updatedById: actor.userId, version: { increment: 1 } } });
  await audit({ actorUserId: actor.userId, action: "product.image_uploaded", entityType: "Product", entityId: productId, after: { path: saved.storagePath }, requestId: meta.requestId, ip: meta.ip });
  return { path: saved.storagePath };
}

export async function serveProductImage(path: string): Promise<Buffer> {
  return readPublicImage(path, "products");
}
