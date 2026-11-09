/**
 * Producer profiles & the producer self-service portal (owner STAGE 4 §11).
 *
 * Producers are beneficiaries with production capability. Portal access is
 * scoped exactly like sponsor representatives: UserRole(PRODUCER,
 * scopeType="producer", scopeId=producer.id) + producer.portalEnabled —
 * producers can ONLY ever see their own authorized records.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { randomUUID, createHash } from "node:crypto";

const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextProducerNo } from "@/modules/codes";
import { dispatchNotification } from "./notify.service";

export interface ProducerInput {
  personId: string;
  beneficiaryId?: string;
  workshopId?: string;
  skills?: string;
  bio?: string;
  contractNotes?: string;
  status?: string;
}

export async function createProducer(input: ProducerInput, actor: { userId: string }, meta: RequestMeta) {
  const person = await db.person.findUnique({ where: { id: input.personId } });
  if (!person || person.deletedAt) throw errors.notFound("Person not found");
  const existing = await db.producer.findFirst({ where: { personId: input.personId, deletedAt: null } });
  if (existing) throw errors.conflict("Person already registered as a producer", "این شخص قبلاً به‌عنوان تولیدگر ثبت شده است.");
  const producer = await db.producer.create({
    data: {
      producerNo: await nextProducerNo(),
      personId: input.personId,
      beneficiaryId: input.beneficiaryId,
      workshopId: input.workshopId,
      skills: input.skills,
      bio: input.bio,
      contractNotes: input.contractNotes,
      status: input.status ?? "active",
      createdById: actor.userId,
    },
  });
  await audit({ actorUserId: actor.userId, action: "producer.created", entityType: "Producer", entityId: producer.id, after: { producerNo: producer.producerNo }, requestId: meta.requestId, ip: meta.ip });
  return producer;
}

export async function updateProducer(id: string, input: Partial<ProducerInput>, actor: { userId: string }, meta: RequestMeta) {
  const producer = await db.producer.findUnique({ where: { id } });
  if (!producer || producer.deletedAt) throw errors.notFound("Producer not found");
  const updated = await db.producer.update({
    where: { id },
    data: {
      beneficiaryId: input.beneficiaryId ?? undefined,
      workshopId: input.workshopId ?? undefined,
      skills: input.skills ?? undefined,
      bio: input.bio ?? undefined,
      contractNotes: input.contractNotes ?? undefined,
      status: input.status ?? undefined,
    },
  });
  await audit({ actorUserId: actor.userId, action: "producer.updated", entityType: "Producer", entityId: id, after: { status: updated.status }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function listProducers(params: { q?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(params.status ? { status: params.status } : {}),
    ...(params.q ? { person: { OR: [{ firstName: { contains: params.q } }, { lastName: { contains: params.q } }] } } : {}),
  };
  const [rows, total] = await Promise.all([
    db.producer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        person: { select: { firstName: true, lastName: true, phone: true } },
        workshop: { select: { nameFa: true } },
        _count: { select: { products: true, tasks: true } },
      },
    }),
    db.producer.count({ where }),
  ]);
  return { rows, total };
}

export async function getProducer(id: string) {
  const producer = await db.producer.findUnique({
    where: { id },
    include: {
      person: true,
      workshop: true,
      products: { where: { deletedAt: null }, select: { id: true, productNo: true, nameFa: true, sku: true, status: true, priceToman: true } },
      _count: { select: { tasks: true } },
    },
  });
  if (!producer || producer.deletedAt) throw errors.notFound("Producer not found");
  const beneficiary = producer.beneficiaryId ? await db.beneficiary.findUnique({ where: { id: producer.beneficiaryId }, select: { id: true, beneficiaryCode: true } }) : null;
  return { ...producer, beneficiary };
}

/**
 * Enable the portal for a producer and mint a one-time password-set token
 * (same UX as sponsor-rep onboarding). Returns the token once — it is stored
 * hashed and surfaces only to the authorized operator.
 */
export async function enablePortal(id: string, actor: { userId: string }, meta: RequestMeta) {
  const portalEnabledSetting = await db.systemSetting.findUnique({ where: { key: "producers.portal_enabled" } });
  const globallyEnabled = portalEnabledSetting ? JSON.parse(portalEnabledSetting.valueJson) === true : true;
  if (!globallyEnabled) {
    throw errors.business("Producer portal is disabled foundation-wide", "پرتال تولیدگران در سطح خیریه غیرفعال است.");
  }
  const producer = await db.producer.findUnique({ where: { id }, include: { person: true } });
  if (!producer || producer.deletedAt) throw errors.notFound("Producer not found");
  if (producer.status !== "active") throw errors.business("Only active producers can access the portal", "فقط تولیدگران فعال پرتال دارند.");

  const token = `npr_${randomUUID().replace(/-/g, "")}`;
  const expiresAt = new Date(Date.now() + 7 * 86_400_000);

  let userId = producer.userId;
  const identifier = producer.person.phone ?? producer.personId;
  if (!userId) {
    const email = `${producer.producerNo.toLowerCase()}@portal.noorehsan.local`;
    const user = await db.user.create({
      data: { personId: producer.personId, email, displayNameFa: `${producer.person.firstName} ${producer.person.lastName}`, status: "active" },
    });
    await db.verificationToken.create({
      data: { userId: user.id, identifier, kind: "password_reset", tokenHash: sha256Hex(token), expiresAt },
    });
    const producerRole = await db.role.findUnique({ where: { code: "PRODUCER" } });
    if (!producerRole) throw errors.business("PRODUCER role missing", "نقش تولیدگر یافت نشد.");
    await db.userRole.upsert({
      where: { userId_roleId_scopeType_scopeId: { userId: user.id, roleId: producerRole.id, scopeType: "producer", scopeId: producer.id } },
      create: { userId: user.id, roleId: producerRole.id, scopeType: "producer", scopeId: producer.id },
      update: {},
    });
    userId = user.id;
  } else {
    await db.verificationToken.create({
      data: { userId, identifier, kind: "password_reset", tokenHash: sha256Hex(token), expiresAt },
    });
  }
  const updated = await db.producer.update({
    where: { id },
    data: { portalEnabled: true, portalInvitedAt: new Date(), userId },
  });
  await audit({ actorUserId: actor.userId, action: "producer.portal_enabled", entityType: "Producer", entityId: id, after: { userId }, requestId: meta.requestId, ip: meta.ip });
  if (userId) {
    await dispatchNotification({
      kind: "producer_portal_enabled",
      userId,
      titleFa: "پرتال تولیدگر فعال شد",
      bodyFa: "برای ورود ابتدا گذرواژهٔ خود را تنظیم کنید. لینک تنظیم از دفتر خیریه برای شما ارسال می‌شود.",
      link: "/account/producer",
    });
  }
  return { producer: updated, portalToken: token };
}

export async function disablePortal(id: string, actor: { userId: string }, meta: RequestMeta) {
  const producer = await db.producer.findUnique({ where: { id } });
  if (!producer || producer.deletedAt) throw errors.notFound("Producer not found");
  const updated = await db.producer.update({ where: { id }, data: { portalEnabled: false } });
  if (producer.userId) {
    const producerRole = await db.role.findUnique({ where: { code: "PRODUCER" } });
    if (producerRole) {
      await db.userRole.deleteMany({ where: { userId: producer.userId, roleId: producerRole.id, scopeType: "producer", scopeId: id } });
    }
  }
  await audit({ actorUserId: actor.userId, action: "producer.portal_disabled", entityType: "Producer", entityId: id, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

// ---------------------------------------------------------------------------
// Producer portal payload (scoped strictly to the actor's producer scope)
// ---------------------------------------------------------------------------
export function producerScopeIds(actor: { roles: Array<{ code: string; scopeType: string; scopeId: string }> }): string[] {
  return actor.roles
    .filter((r) => r.code === "PRODUCER" && r.scopeType === "producer" && r.scopeId)
    .map((r) => r.scopeId);
}

export async function producerPortalPayload(actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }> }) {
  const globallyEnabled = await (async () => {
    const row = await db.systemSetting.findUnique({ where: { key: "producers.portal_enabled" } });
    return row ? JSON.parse(row.valueJson) === true : true;
  })();
  if (!globallyEnabled) {
    throw errors.business("Producer portal is currently disabled", "پرتال تولیدگران در حال حاضر غیرفعال است.");
  }
  const scoped = producerScopeIds(actor);
  if (scoped.length === 0) {
    throw errors.business("No producer scope on this account", "حساب شما به هیچ تولیدگری متصل نیست.");
  }
  const producers = await db.producer.findMany({
    where: { id: { in: scoped }, deletedAt: null, portalEnabled: true, status: "active" },
    include: { person: { select: { firstName: true, lastName: true } }, workshop: { select: { nameFa: true } } },
  });
  if (producers.length === 0) {
    throw errors.business("Producer portal is not enabled for this account", "پرتال تولیدگر برای حساب شما فعال نیست.");
  }
  const producerIds = producers.map((p) => p.id);

  const [tasksRaw, products, entitlements, payouts, ledger] = await Promise.all([
    db.productionTask.findMany({
      where: { producerId: { in: producerIds } },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { workOrder: { select: { workOrderNo: true, titleFa: true } } },
    }),
    db.product.findMany({
      where: { producerId: { in: producerIds }, deletedAt: null },
      select: { id: true, productNo: true, nameFa: true, sku: true, status: true, priceToman: true, imagesJson: true },
      orderBy: { createdAt: "desc" },
    }),
    db.producerEntitlement.findMany({
      where: { producerId: { in: producerIds } },
      orderBy: { createdAt: "desc" },
      include: { order: { select: { orderNo: true } }, product: { select: { nameFa: true } } },
    }),
    db.producerPayout.findMany({ where: { producerId: { in: producerIds } }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.producerLedgerEntry.findMany({ where: { producerId: { in: producerIds } }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const taskProductIds = [...new Set(tasksRaw.map((t) => t.productId).filter((x): x is string => !!x))];
  const taskProducts = taskProductIds.length ? await db.product.findMany({ where: { id: { in: taskProductIds } }, select: { id: true, nameFa: true, sku: true } }) : [];
  const taskProductMap = new Map(taskProducts.map((p) => [p.id, p]));
  const tasks = tasksRaw.map((t) => ({ ...t, product: t.productId ? taskProductMap.get(t.productId) ?? null : null }));

  const sumBy = (t: string) => ledger.filter((e) => e.entryType === t).reduce((s, e) => s + e.amountToman, 0);
  const lifetimeEarned = sumBy("earning");
  const reversed = sumBy("reversal");
  const adjustments = sumBy("adjustment");
  const paidOut = payouts.filter((p) => p.status === "paid").reduce((s, p) => s + p.amountToman, 0);
  const balances = {
    pending: entitlements.filter((e) => e.status === "pending").reduce((s, e) => s + e.amountToman, 0),
    approved: entitlements.filter((e) => e.status === "approved").reduce((s, e) => s + e.amountToman, 0),
    payable: entitlements.filter((e) => e.status === "payable").reduce((s, e) => s + (e.amountToman - e.reversedAmountToman), 0),
    paid: paidOut,
    lifetimeEarned,
    currentBalance: lifetimeEarned - reversed + adjustments - paidOut,
  };
  return { producers, tasks, products, entitlements, payouts, ledger: ledger.slice(0, 50), balances };
}

/** Producer-side task action (progress update / submit) — own scope only. */
export async function producerTaskAction(
  actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }> },
  taskId: string,
  action: "progress" | "start" | "submit",
  input: { progressPercent?: number; completedQty?: number; note?: string },
  meta: RequestMeta,
) {
  const scoped = producerScopeIds(actor);
  if (scoped.length === 0) throw errors.business("No producer scope on this account", "حساب شما به هیچ تولیدگری متصل نیست.");
  const task = await db.productionTask.findUnique({ where: { id: taskId }, include: { producer: { include: { person: true } } } });
  if (!task) throw errors.notFound("Task not found");
  if (!scoped.includes(task.producerId)) {
    throw errors.business("This task belongs to another producer", "این تکلیف متعلق به تولیدگر دیگری است.");
  }
  const workflow: Record<string, string[]> = {
    assigned: ["in_progress"],
    in_progress: ["submitted"],
    submitted: [],
    approved: [],
    rejected: ["in_progress"],
    cancelled: [],
  };
  if (action === "start") {
    if (!workflow[task.status]?.includes("in_progress")) {
      throw errors.business(`Task in status ${task.status} cannot be started`, `تکلیف در وضعیت «${task.status}» قابل شروع نیست.`);
    }
    const updated = await db.productionTask.update({ where: { id: taskId }, data: { status: "in_progress", startedAt: new Date(), progressPercent: Math.max(task.progressPercent, input.progressPercent ?? 0) } });
    await audit({ actorUserId: actor.userId, action: "production.task_started", entityType: "ProductionTask", entityId: taskId, requestId: meta.requestId, ip: meta.ip });
    return updated;
  }
  if (action === "progress") {
    const pct = input.progressPercent;
    if (pct === undefined || pct < 0 || pct > 100) throw errors.validationFa("progressPercent must be 0..100", "درصد پیشرفت باید بین ۰ تا ۱۰۰ باشد.");
    const updated = await db.productionTask.update({ where: { id: taskId }, data: { progressPercent: pct } });
    await audit({ actorUserId: actor.userId, action: "production.task_progress", entityType: "ProductionTask", entityId: taskId, after: { progressPercent: pct }, requestId: meta.requestId, ip: meta.ip });
    return updated;
  }
  // submit
  if (!workflow[task.status]?.includes("submitted")) {
    throw errors.business(`Task in status ${task.status} cannot be submitted`, `تکلیف در وضعیت «${task.status}» قابل ارسال نیست.`);
  }
  const completedQty = input.completedQty ?? task.quantity;
  if (!Number.isInteger(completedQty) || completedQty < 0 || completedQty > task.quantity) {
    throw errors.validationFa("completedQty out of range", "تعداد تولیدشده خارج از محدوده است.");
  }
  const updated = await db.productionTask.update({
    where: { id: taskId },
    data: { status: "submitted", completedQty, progressPercent: 100, submittedAt: new Date(), reviewNote: input.note ?? task.reviewNote },
  });
  await audit({ actorUserId: actor.userId, action: "production.task_submitted", entityType: "ProductionTask", entityId: taskId, after: { completedQty, note: input.note }, requestId: meta.requestId, ip: meta.ip });
  // Office follow-up notification
  await dispatchNotification({
    kind: "production_task_submitted",
    roleCodes: ["STORE_MANAGER", "EMPOWERMENT_MANAGER", "OPERATIONS_MANAGER"],
    titleFa: "تکلیف تولید برای بررسی ارسال شد",
    bodyFa: `تکلیف ${task.taskNo} توسط ${task.producer.person.firstName} ${task.producer.person.lastName} ارسال شد (${completedQty} از ${task.quantity}).`,
    link: "/office/production",
  });
  return updated;
}
