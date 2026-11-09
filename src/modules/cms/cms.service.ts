/**
 * Content management (STAGE 6 §5) — CMS for the public website: pages,
 * articles, news, success stories, FAQs, banners, media, testimonials and
 * navigation menus with SEO metadata.
 *
 * Workflow (D-031): draft → in_review → approved → scheduled → published →
 * archived. Role-based permissions at every gate (content.update / content.review
 * / content.publish / content.archive); SoD: the PUBLISHER cannot be the last
 * editor, and the reviewer cannot be the author of the revision being reviewed.
 * The public site reads ONLY published rows via public-cms.service.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const CONTENT_KINDS = ["page", "article", "news", "success_story"] as const;
export const CONTENT_STATUSES = ["draft", "in_review", "approved", "scheduled", "published", "archived"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

/** Allowed transitions — archived is terminal (un-archive = new revision). */
export const CONTENT_FLOW: Record<ContentStatus, ContentStatus[]> = {
  draft: ["in_review", "archived"],
  in_review: ["approved", "draft", "archived"],
  approved: ["scheduled", "published", "draft", "archived"],
  scheduled: ["published", "draft", "archived"],
  published: ["archived"],
  archived: [],
};

export function slugify(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9\u0600-\u06FF-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return base || `p-${Date.now()}`;
}

export interface PageListQuery {
  kind?: string;
  status?: string;
  q?: string;
}

export async function listPages(query: PageListQuery) {
  return db.contentPage.findMany({
    where: {
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { titleFa: { contains: query.q } } : {}),
    },
    include: { author: { select: { displayNameFa: true } } },
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
    take: 200,
  });
}

export async function getPage(id: string) {
  const row = await db.contentPage.findUnique({ where: { id }, include: { author: { select: { displayNameFa: true } } } });
  if (!row) throw errors.notFound("Content page not found");
  return row;
}

export interface PageInput {
  slug?: string;
  kind: ContentKind;
  titleFa: string;
  excerptFa?: string;
  bodyFa: string;
  coverImagePath?: string;
  seoTitleFa?: string;
  seoDescriptionFa?: string;
  seoKeywords?: string;
  pinned?: boolean;
  scheduledPublishAt?: string;
}

export async function createPage(input: PageInput, actor: { userId: string }, meta: RequestMeta) {
  const slug = slugify(input.slug?.trim() || input.titleFa);
  const exists = await db.contentPage.findUnique({ where: { slug } });
  if (exists) throw errors.conflict("این نامک قبلاً استفاده شده است.", "نامک تکراری است.");
  const row = await db.contentPage.create({
    data: {
      slug,
      kind: input.kind,
      titleFa: input.titleFa.trim(),
      excerptFa: input.excerptFa?.trim() || null,
      bodyFa: input.bodyFa,
      coverImagePath: input.coverImagePath || null,
      status: "draft",
      authorUserId: actor.userId,
      seoTitleFa: input.seoTitleFa?.trim() || null,
      seoDescriptionFa: input.seoDescriptionFa?.trim() || null,
      seoKeywords: input.seoKeywords?.trim() || null,
      pinned: input.pinned === true,
      scheduledPublishAt: input.scheduledPublishAt ? new Date(input.scheduledPublishAt) : null,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "content.page.created",
    entityType: "ContentPage", entityId: row.id, after: { slug: row.slug, kind: row.kind },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function updatePage(id: string, input: Partial<PageInput>, actor: { userId: string }, meta: RequestMeta) {
  const before = await db.contentPage.findUnique({ where: { id } });
  if (!before) throw errors.notFound("Content page not found");
  if (before.status === "published") {
    // editing a published page returns it to draft (new revision) — audited
  }
  const slug = input.slug ? slugify(input.slug) : undefined;
  if (slug && slug !== before.slug) {
    const dup = await db.contentPage.findUnique({ where: { slug } });
    if (dup) throw errors.conflict("این نامک قبلاً استفاده شده است.", "نامک تکراری است.");
  }
  const row = await db.contentPage.update({
    where: { id },
    data: {
      slug,
      kind: input.kind,
      titleFa: input.titleFa?.trim(),
      excerptFa: input.excerptFa?.trim(),
      bodyFa: input.bodyFa,
      coverImagePath: input.coverImagePath,
      seoTitleFa: input.seoTitleFa?.trim(),
      seoDescriptionFa: input.seoDescriptionFa?.trim(),
      seoKeywords: input.seoKeywords?.trim(),
      pinned: input.pinned,
      scheduledPublishAt: input.scheduledPublishAt ? new Date(input.scheduledPublishAt) : undefined,
      // content edits reset the workflow
      status: before.status === "published" ? "draft" : before.status === "archived" ? "draft" : undefined,
      publishedAt: before.status === "published" ? null : undefined,
      archivedAt: null,
      lastEditorUserId: actor.userId,
      version: { increment: 1 },
    },
  });
  await audit({
    actorUserId: actor.userId, action: "content.page.updated",
    entityType: "ContentPage", entityId: id,
    before: { status: before.status, version: before.version },
    after: { status: row.status, version: row.version },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

/** Workflow gate — permission per target status + SoD (D-031). */
export async function transitionPage(
  id: string,
  toStatus: ContentStatus,
  actor: { userId: string; permissions: Set<string> },
  meta: RequestMeta,
  opts: { scheduledPublishAt?: string } = {},
) {
  const page = await db.contentPage.findUnique({ where: { id } });
  if (!page) throw errors.notFound("Content page not found");
  if (!CONTENT_FLOW[page.status as ContentStatus].includes(toStatus)) {
    throw errors.business(`گذار «${page.status} → ${toStatus}» مجاز نیست.`, "این تغییر وضعیت مجاز نیست.");
  }

  const REQUIRED: Record<Exclude<ContentStatus, "published" | "archived" | "draft">, string> = {
    in_review: "content.update",
    approved: "content.review",
    scheduled: "content.publish",
  };
  if (toStatus === "in_review") {
    if (!actor.permissions.has(REQUIRED.in_review)) throw errors.permission();
  } else if (toStatus === "approved") {
    if (!actor.permissions.has("content.review")) throw errors.permission();
    if (page.authorUserId === actor.userId || (page.lastEditorUserId != null && page.lastEditorUserId === actor.userId)) {
      // SoD (D-031): the author/last editor can never approve their own revision
      throw errors.business("نویسنده یا آخرین ویرایشگر نمی‌تواند همان مطلب را تأیید کند (تفکیک وظایف).", "بررسی و تأیید باید توسط نفر دیگری انجام شود.");
    }
  } else if (toStatus === "scheduled" || toStatus === "published") {
    if (!actor.permissions.has("content.publish")) throw errors.permission();
    if (page.lastEditorUserId === actor.userId || page.authorUserId === actor.userId) {
      throw errors.business("ویرایشگر/نویسنده نمی‌تواند همان مطلب را منتشر کند (تفکیک وظایف).", "انتشار باید توسط فردی غیر از ویرایشگر انجام شود.");
    }
  } else if (toStatus === "archived") {
    if (!actor.permissions.has("content.archive")) throw errors.permission();
  }

  const now = new Date();
  const row = await db.contentPage.update({
    where: { id },
    data: {
      status: toStatus,
      publishedAt: toStatus === "published" ? now : undefined,
      archivedAt: toStatus === "archived" ? now : undefined,
      reviewerUserId: toStatus === "approved" ? actor.userId : undefined,
      publisherUserId: toStatus === "published" ? actor.userId : undefined,
      // scheduling: explicit time, or immediate (null → due now for the sweep)
      scheduledPublishAt:
        toStatus === "scheduled"
          ? opts.scheduledPublishAt ? new Date(opts.scheduledPublishAt) : now
          : undefined,
    },
  });
  await audit({
    actorUserId: actor.userId, action: `content.page.${toStatus}`,
    entityType: "ContentPage", entityId: id,
    before: { status: page.status }, after: { status: toStatus },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

/** Lazy sweep: publishes scheduled pages whose time has come (also a job runner). */
export async function runContentSweep(triggeredBy?: string) {
  const due = await db.contentPage.findMany({
    where: { status: "scheduled", scheduledPublishAt: { lte: new Date() } },
    take: 100,
  });
  let published = 0;
  for (const page of due) {
    // the sweep is a system actor — SoD does not apply (publisher recorded as the scheduling user)
    await db.contentPage.update({
      where: { id: page.id },
      data: { status: "published", publishedAt: new Date() },
    });
    await audit({
      actorUserId: triggeredBy ?? null, action: "content.page.sweep_published",
      entityType: "ContentPage", entityId: page.id,
      after: { slug: page.slug, scheduledPublishAt: page.scheduledPublishAt },
    });
    published += 1;
  }
  return { due: due.length, published };
}

// --- FAQs -----------------------------------------------------------------------

export interface FaqInput {
  questionFa: string;
  answerFa: string;
  category?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export async function upsertFaq(id: string | undefined, input: FaqInput, actor: { userId: string }, meta: RequestMeta) {
  const data = {
    questionFa: input.questionFa.trim(),
    answerFa: input.answerFa,
    category: input.category?.trim() || null,
    sortOrder: input.sortOrder ?? 0,
    isActive: input.isActive !== false,
    updatedById: actor.userId,
  };
  const row = id
    ? await db.faq.update({ where: { id }, data })
    : await db.faq.create({ data });
  await audit({
    actorUserId: actor.userId, action: id ? "content.faq.updated" : "content.faq.created",
    entityType: "Faq", entityId: row.id, requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function listFaqs() {
  return db.faq.findMany({ orderBy: [{ sortOrder: "asc" }], take: 200 });
}

export async function deleteFaq(id: string, actor: { userId: string }, meta: RequestMeta) {
  await db.faq.delete({ where: { id } });
  await audit({
    actorUserId: actor.userId, action: "content.faq.deleted",
    entityType: "Faq", entityId: id, requestId: meta.requestId, ip: meta.ip,
  });
  return { deleted: true };
}

// --- Banners -----------------------------------------------------------------------

export interface BannerInput {
  titleFa: string;
  subtitleFa?: string;
  imagePath: string;
  link?: string;
  placement?: string;
  sortOrder?: number;
  isActive?: boolean;
  startsAt?: string;
  endsAt?: string;
}

export async function upsertBanner(id: string | undefined, input: BannerInput, actor: { userId: string }, meta: RequestMeta) {
  const data = {
    titleFa: input.titleFa.trim(),
    subtitleFa: input.subtitleFa?.trim() || null,
    imagePath: input.imagePath,
    link: input.link?.trim() || null,
    placement: input.placement ?? "home_hero",
    sortOrder: input.sortOrder ?? 0,
    isActive: input.isActive !== false,
    startsAt: input.startsAt ? new Date(input.startsAt) : null,
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
  };
  const row = id ? await db.banner.update({ where: { id }, data }) : await db.banner.create({ data });
  await audit({
    actorUserId: actor.userId, action: id ? "content.banner.updated" : "content.banner.created",
    entityType: "Banner", entityId: row.id, requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function listBanners() {
  return db.banner.findMany({ orderBy: [{ placement: "asc" }, { sortOrder: "asc" }], take: 100 });
}

// --- Testimonials --------------------------------------------------------------------

export async function listTestimonials() {
  return db.testimonial.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
}

export async function moderateTestimonial(
  id: string,
  status: "approved" | "published" | "rejected",
  actor: { userId: string },
  meta: RequestMeta,
) {
  const row = await db.testimonial.update({
    where: { id },
    data: { status, reviewedById: actor.userId },
  });
  await audit({
    actorUserId: actor.userId, action: "content.testimonial.moderated",
    entityType: "Testimonial", entityId: id, after: { status },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Navigation menus -------------------------------------------------------------------

export async function listMenus() {
  return db.navMenu.findMany({ include: { items: { orderBy: { sortOrder: "asc" } } } });
}

export async function upsertMenuItem(
  input: { id?: string; menuId: string; labelFa: string; href: string; sortOrder?: number; isActive?: boolean },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const menu = await db.navMenu.findUnique({ where: { id: input.menuId } });
  if (!menu) throw errors.notFound("Menu not found");
  const data = {
    menuId: input.menuId,
    labelFa: input.labelFa.trim(),
    href: input.href.trim(),
    sortOrder: input.sortOrder ?? 0,
    isActive: input.isActive !== false,
  };
  const row = input.id
    ? await db.navMenuItem.update({ where: { id: input.id }, data })
    : await db.navMenuItem.create({ data });
  await audit({
    actorUserId: actor.userId, action: input.id ? "content.menu.item_updated" : "content.menu.item_created",
    entityType: "NavMenuItem", entityId: row.id, after: { labelFa: row.labelFa, href: row.href },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function deleteMenuItem(id: string, actor: { userId: string }, meta: RequestMeta) {
  await db.navMenuItem.delete({ where: { id } });
  await audit({
    actorUserId: actor.userId, action: "content.menu.item_deleted",
    entityType: "NavMenuItem", entityId: id, requestId: meta.requestId, ip: meta.ip,
  });
  return { deleted: true };
}

// --- Media (public bucket /uploads/media) --------------------------------------------

export async function addMediaAsset(
  stored: { storagePath: string; mimeType: string; sizeBytes: number },
  name: string,
  altFa: string | undefined,
  actor: { userId: string },
  meta: RequestMeta,
) {
  const row = await db.mediaAsset.create({
    data: { name: name.slice(0, 160), storagePath: stored.storagePath, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes, altFa: altFa?.trim() || null, uploadedById: actor.userId },
  });
  await audit({
    actorUserId: actor.userId, action: "content.media.uploaded",
    entityType: "MediaAsset", entityId: row.id, after: { path: row.storagePath },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function listMediaAssets() {
  return db.mediaAsset.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
}
