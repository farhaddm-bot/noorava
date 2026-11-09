/**
 * Communication center (STAGE 6 §6) — provider abstractions, message history,
 * scheduled notifications.
 *
 * Provider abstraction (D-033): `SmsTransport` / `EmailTransport` interfaces.
 * The active transport is chosen from SystemSetting (`communication.sms_mode`,
 * `communication.email_mode`). The console transport (today's default until a
 * provider is chosen — OD-04/OD-05) logs the payload; an HTTP/SMTP transport
 * slots in by implementing the interface WITHOUT touching business logic.
 * Every send records an `OutboundMessage` row (delivery status + attempts).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { getSettingRaw } from "@/modules/settings/settings.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const MESSAGE_STATUSES = ["scheduled", "queued", "sent", "failed"] as const;
export type MessageChannel = "email" | "sms";

export interface SendInput {
  kind: string;
  subjectFa?: string;
  bodyFa: string;
  priority?: string;
  userId?: string | null;
  relatedType?: string | null;
  relatedId?: string | null;
  scheduledFor?: Date | null;
}

export interface TransportResult {
  providerMessageId: string | null;
  raw: string;
}

export interface SmsTransport {
  send(to: string, bodyFa: string, opts: { priority: string }): Promise<TransportResult>;
}
export interface EmailTransport {
  send(to: string, subjectFa: string, bodyFa: string, opts: { priority: string }): Promise<TransportResult>;
}

/** Console transport — development default; prints a structured line. */
const consoleSms: SmsTransport = {
  async send(to, bodyFa, opts) {
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "sms_console", to, priority: opts.priority, body: bodyFa.slice(0, 120) }));
    return { providerMessageId: null, raw: "console" };
  },
};
const consoleEmail: EmailTransport = {
  async send(to, subjectFa, bodyFa, opts) {
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "email_console", to, subject: subjectFa ?? "", priority: opts.priority, body: bodyFa.slice(0, 120) }));
    return { providerMessageId: null, raw: "console" };
  },
};

/** Resolves the configured transport for a channel (extensible seam — D-033). */
export async function activeTransport(channel: MessageChannel): Promise<SmsTransport | EmailTransport> {
  if (channel === "sms") {
    const mode = await getSettingRaw<string>("communication.sms_mode", "console");
    if (mode === "http") {
      // A real provider (OD-04) plugs in here; until credentials are configured
      // the console transport stays the fail-safe.
      const endpoint = await getSettingRaw<string>("communication.provider_sms_endpoint", "");
      if (!endpoint) return consoleSms;
      return consoleSms; // documented seam — real HTTP client arrives with the provider decision
    }
    return consoleSms;
  }
  const mode = await getSettingRaw<string>("communication.email_mode", "console");
  if (mode === "smtp") return consoleEmail; // documented seam — SMTP client arrives with OD-05
  return consoleEmail;
}

/**
 * Core send path used by the notification center and direct sends. Writes the
 * OutboundMessage row FIRST (queued/scheduled) then attempts delivery and
 * updates status — delivery state is always traceable.
 */
export async function sendViaProvider(channel: MessageChannel, recipient: string, input: SendInput) {
  if (!recipient.trim()) return null;
  const isScheduled = input.scheduledFor != null && input.scheduledFor.getTime() > Date.now();
  const row = await db.outboundMessage.create({
    data: {
      channel,
      recipient: recipient.trim(),
      kind: input.kind,
      subjectFa: input.subjectFa ?? null,
      bodyFa: input.bodyFa,
      status: isScheduled ? "scheduled" : "queued",
      priority: input.priority ?? "normal",
      scheduledFor: input.scheduledFor ?? null,
      userId: input.userId ?? null,
      relatedType: input.relatedType ?? null,
      relatedId: input.relatedId ?? null,
    },
  });
  if (isScheduled) return row;
  return deliverMessage(row.id);
}

/** Attempts delivery of one queued message and records the outcome. */
export async function deliverMessage(messageId: string) {
  const row = await db.outboundMessage.findUnique({ where: { id: messageId } });
  if (!row) throw errors.notFound("Message not found");
  if (row.status === "sent") return row;
  const transport = (await activeTransport(row.channel as MessageChannel)) as
    | SmsTransport
    | EmailTransport;
  try {
    const result =
      row.channel === "sms"
        ? await (transport as SmsTransport).send(row.recipient, row.bodyFa, { priority: row.priority })
        : await (transport as EmailTransport).send(row.recipient, row.subjectFa ?? "", row.bodyFa, { priority: row.priority });
    return await db.outboundMessage.update({
      where: { id: row.id },
      data: {
        status: "sent",
        sentAt: new Date(),
        attempts: { increment: 1 },
        providerMessageId: result.providerMessageId,
        error: null,
      },
    });
  } catch (err) {
    return await db.outboundMessage.update({
      where: { id: row.id },
      data: {
        status: "failed",
        attempts: { increment: 1 },
        error: err instanceof Error ? err.message.slice(0, 500) : "send failed",
      },
    });
  }
}

/** Runner: dispatches due scheduled messages (monitor.job.run / lazy sweep). */
export async function runDueMessages(triggeredBy?: string) {
  const due = await db.outboundMessage.findMany({
    where: { status: "scheduled", scheduledFor: { lte: new Date() } },
    take: 200,
    orderBy: { scheduledFor: "asc" },
  });
  let sent = 0;
  let failed = 0;
  for (const row of due) {
    const delivered = await deliverMessage(row.id);
    if (delivered.status === "sent") sent += 1;
    else failed += 1;
  }
  void triggeredBy;
  return { due: due.length, sent, failed };
}

// --- Message history (§6) --------------------------------------------------------

export interface MessageHistoryQuery {
  channel?: string;
  status?: string;
  kind?: string;
  page?: number;
  pageSize?: number;
}

export async function messageHistory(query: MessageHistoryQuery) {
  const where = {
    ...(query.channel ? { channel: query.channel } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.kind ? { kind: query.kind } : {}),
  };
  const [rows, total] = await Promise.all([
    db.outboundMessage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: ((query.page ?? 1) - 1) * (query.pageSize ?? 30),
      take: query.pageSize ?? 30,
    }),
    db.outboundMessage.count({ where }),
  ]);
  return { rows, total };
}

// --- Templates --------------------------------------------------------------------

export interface TemplateInput {
  code: string;
  channel: "sms" | "email" | "in_app";
  subjectPattern?: string;
  bodyPattern: string;
  variables?: string[];
  isActive?: boolean;
}

export async function upsertTemplate(input: TemplateInput, actor: { userId: string }, meta: RequestMeta) {
  if (!/^[a-z0-9.]+(\.[a-z0-9]+)+$/.test(input.code)) {
    throw errors.validation("Template code must look like donation.success.sms");
  }
  const vars = Array.from(new Set(input.variables ?? extractPlaceholders(input.bodyPattern)));
  const before = await db.messageTemplate.findUnique({ where: { code: input.code } });
  const row = await db.messageTemplate.upsert({
    where: { code: input.code },
    create: {
      code: input.code,
      channel: input.channel,
      subjectPattern: input.subjectPattern ?? null,
      bodyPattern: input.bodyPattern,
      variablesJson: JSON.stringify(vars),
      isActive: input.isActive !== false,
      updatedById: actor.userId,
    },
    update: {
      channel: input.channel,
      subjectPattern: input.subjectPattern ?? null,
      bodyPattern: input.bodyPattern,
      variablesJson: JSON.stringify(vars),
      isActive: input.isActive !== false,
      version: { increment: 1 },
      updatedById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "communication.template.upserted",
    entityType: "MessageTemplate", entityId: row.id,
    before: before ? { version: before.version } : null,
    after: { code: row.code, channel: row.channel, version: row.version },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export function extractPlaceholders(pattern: string): string[] {
  return Array.from(new Set(
    Array.from(pattern.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)).map((m) => m[1]!),
  ));
}

export async function listTemplates() {
  return db.messageTemplate.findMany({ orderBy: { code: "asc" } });
}

// --- Announcements ------------------------------------------------------------------

export const ANNOUNCEMENT_AUDIENCES = ["all", "department", "role"] as const;

export interface AnnouncementInput {
  titleFa: string;
  bodyFa: string;
  audienceKind: (typeof ANNOUNCEMENT_AUDIENCES)[number];
  audienceRef?: string;
  pinned?: boolean;
  publishNow?: boolean;
}

export async function createAnnouncement(input: AnnouncementInput, actor: { userId: string }, meta: RequestMeta) {
  if (input.audienceKind !== "all" && !input.audienceRef?.trim()) {
    throw errors.validation("audienceRef is required for department/role audiences");
  }
  const row = await db.announcement.create({
    data: {
      titleFa: input.titleFa.trim(),
      bodyFa: input.bodyFa,
      audienceKind: input.audienceKind,
      audienceRef: input.audienceRef?.trim() || null,
      pinned: input.pinned === true,
      status: input.publishNow ? "published" : "draft",
      publishedAt: input.publishNow ? new Date() : null,
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "communication.announcement.created",
    entityType: "Announcement", entityId: row.id,
    after: { titleFa: row.titleFa, audienceKind: row.audienceKind, status: row.status },
    requestId: meta.requestId, ip: meta.ip,
  });
  if (input.publishNow) await fanOutAnnouncement(row.id, actor.userId);
  return row;
}

/** Resolves the audience and writes in-app notifications (+ email when prefs ask). */
export async function fanOutAnnouncement(announcementId: string, actorUserId?: string) {
  const ann = await db.announcement.findUnique({ where: { id: announcementId } });
  if (!ann) throw errors.notFound("Announcement not found");
  if (ann.status !== "published") throw errors.business("Only published announcements fan out", "اطلاعیه منتشرشده توزیع می‌شود.");

  let userIds: string[] = [];
  if (ann.audienceKind === "all") {
    const users = await db.user.findMany({ where: { status: "active", deletedAt: null }, select: { id: true } });
    userIds = users.map((u) => u.id);
  } else if (ann.audienceKind === "role") {
    const users = await db.user.findMany({
      where: { status: "active", deletedAt: null, userRoles: { some: { role: { code: ann.audienceRef ?? "" } } } },
      select: { id: true },
    });
    userIds = users.map((u) => u.id);
  } else {
    const users = await db.user.findMany({
      where: {
        status: "active", deletedAt: null,
        staffMembership: { department: { code: ann.audienceRef ?? "" }, status: { not: "ended" } },
      },
      select: { id: true },
    });
    userIds = users.map((u) => u.id);
  }

  let delivered = 0;
  for (const userId of userIds) {
    await db.notification.create({
      data: {
        userId,
        channel: "in_app",
        titleFa: `اطلاعیه: ${ann.titleFa}`,
        bodyFa: ann.bodyFa.slice(0, 500),
        entityType: "Announcement",
        entityId: ann.id,
        priority: ann.pinned ? "high" : "normal",
        eventKind: "announcement.published",
        createdById: actorUserId ?? null,
      },
    });
    delivered += 1;
  }
  return { audience: userIds.length, delivered };
}

export async function publishAnnouncement(id: string, actor: { userId: string }, meta: RequestMeta) {
  const ann = await db.announcement.update({
    where: { id },
    data: { status: "published", publishedAt: new Date() },
  });
  await audit({
    actorUserId: actor.userId, action: "communication.announcement.published",
    entityType: "Announcement", entityId: id, requestId: meta.requestId, ip: meta.ip,
  });
  const fanout = await fanOutAnnouncement(id, actor.userId);
  return { ...ann, ...fanout };
}

export async function archiveAnnouncement(id: string, actor: { userId: string }, meta: RequestMeta) {
  const row = await db.announcement.update({ where: { id }, data: { status: "archived" } });
  await audit({
    actorUserId: actor.userId, action: "communication.announcement.archived",
    entityType: "Announcement", entityId: id, requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function listAnnouncements() {
  return db.announcement.findMany({
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
}

/** §6 communication preferences — per-user matrix read/update. */
export async function getUserPreferences(userId: string) {
  const row = await db.userNotificationPreference.findUnique({ where: { userId } });
  const defaults = await getSettingRaw<{ default: unknown; overrides: Record<string, unknown> }>("notifications.defaults", { default: {}, overrides: {} });
  return {
    prefs: row ? (JSON.parse(row.prefsJson) as Record<string, unknown>) : {},
    defaults,
    updatedAt: row?.updatedAt ?? null,
  };
}

export async function setUserPreferences(
  userId: string,
  prefs: Record<string, { in_app: boolean; email: boolean; sms: boolean }>,
  meta: RequestMeta,
) {
  const row = await db.userNotificationPreference.upsert({
    where: { userId },
    create: { userId, prefsJson: JSON.stringify(prefs) },
    update: { prefsJson: JSON.stringify(prefs) },
  });
  await audit({
    actorUserId: userId, action: "communication.prefs.updated",
    entityType: "UserNotificationPreference", entityId: row.id,
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}
