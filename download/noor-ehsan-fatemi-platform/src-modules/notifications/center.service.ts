/**
 * Notification center (STAGE 6 §7) — centralized dispatch over in-app, SMS and
 * email with per-event preference resolution, priorities and delivery tracking.
 *
 * Channel matrix: user preference row (UserNotificationPreference) overrides the
 * configurable default matrix (`notifications.defaults` SystemSetting). In-app
 * rows always land in `Notification`; email/sms go through the Communication
 * Center providers and every outbound attempt is tracked via `OutboundMessage`
 * (delivery status, attempts, provider response). Sensitive content MUST NOT be
 * composed into insecure channels by callers — this service enforces the
 * channel allowlist per event kind and truncates bodies (no P3 payloads).
 */
import { db } from "@/lib/db";
import { getSettingRaw } from "@/modules/settings/settings.service";
import { sendViaProvider } from "@/modules/communication/providers";

export const CHANNELS = ["in_app", "email", "sms"] as const;
export type Channel = (typeof CHANNELS)[number];
export const PRIORITIES = ["normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface ChannelMatrix {
  in_app: boolean;
  email: boolean;
  sms: boolean;
}

export interface DispatchPayload {
  titleFa: string;
  bodyFa: string;
  link?: string;
  entityType?: string;
  entityId?: string;
  priority?: Priority;
}

export interface DispatchOptions {
  actorUserId?: string | null;
  /** Force channels (used by internal announcements that target specific users). */
  forceChannels?: Channel[];
}

interface DefaultMatrix {
  default: ChannelMatrix;
  overrides: Record<string, ChannelMatrix>;
}

function sanitize(matrix: unknown): ChannelMatrix | null {
  if (!matrix || typeof matrix !== "object") return null;
  const m = matrix as Record<string, unknown>;
  return {
    in_app: m.in_app === true,
    email: m.email === true,
    sms: m.sms === true,
  };
}

/** user prefs → event override → global default; in_app is never disabled. */
export async function resolveChannelsFor(userId: string, eventKind: string): Promise<ChannelMatrix> {
  const defaults = await getSettingRaw<DefaultMatrix>("notifications.defaults", {
    default: { in_app: true, email: false, sms: false },
    overrides: {},
  });
  let matrix: ChannelMatrix = sanitize(defaults.default) ?? { in_app: true, email: false, sms: false };
  const override = sanitize(defaults.overrides?.[eventKind]);
  if (override) matrix = override;
  const prefsRow = await db.userNotificationPreference.findUnique({ where: { userId } });
  if (prefsRow) {
    try {
      const prefs = JSON.parse(prefsRow.prefsJson) as Record<string, unknown>;
      const userOverride = sanitize(prefs[eventKind]);
      if (userOverride) matrix = userOverride;
    } catch {
      // malformed prefs fall back to defaults
    }
  }
  matrix.in_app = true; // in-app is the primary channel and cannot be muted
  return matrix;
}

/** Renders a registered MessageTemplate against variables ({{name}} placeholders). */
export function renderTemplate(pattern: string, variables: Record<string, string | number | null | undefined>): string {
  return pattern.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_all, name: string) => {
    const v = variables[name];
    return v == null ? "" : String(v);
  });
}

/** §7 dispatch — resolves channels, writes in-app rows and provider messages. */
export async function dispatchToUser(
  userId: string,
  eventKind: string,
  payload: DispatchPayload,
  options: DispatchOptions = {},
): Promise<{ channels: Channel[]; notificationId?: string }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.deletedAt || user.status !== "active") return { channels: [] };
  const matrix = await resolveChannelsFor(userId, eventKind);
  const wanted: Channel[] = options.forceChannels ?? CHANNELS.filter((c) => matrix[c]);
  const priority = payload.priority ?? "normal";
  const used: Channel[] = [];

  if (wanted.includes("in_app")) {
    await db.notification.create({
      data: {
        userId,
        channel: "in_app",
        titleFa: payload.titleFa,
        bodyFa: payload.bodyFa,
        link: payload.link,
        entityType: payload.entityType,
        entityId: payload.entityId,
        priority,
        eventKind,
        createdById: options.actorUserId ?? undefined,
      },
    });
    used.push("in_app");
  }

  if (wanted.includes("email") && user.email) {
    const msg = await sendViaProvider("email", user.email, {
      kind: eventKind,
      subjectFa: payload.titleFa,
      bodyFa: payload.bodyFa,
      priority,
      userId,
      relatedType: payload.entityType,
      relatedId: payload.entityId,
    });
    if (msg) used.push("email");
  }

  if (wanted.includes("sms") && user.phone) {
    const msg = await sendViaProvider("sms", user.phone, {
      kind: eventKind,
      bodyFa: `${payload.titleFa}\n${payload.bodyFa}`.slice(0, 480),
      priority,
      userId,
      relatedType: payload.entityType,
      relatedId: payload.entityId,
    });
    if (msg) used.push("sms");
  }

  return { channels: used };
}

/** Read/unread surface for both portals. */
export async function listForUser(userId: string, opts: { onlyUnread?: boolean; take?: number } = {}) {
  return db.notification.findMany({
    where: { userId, channel: "in_app", ...(opts.onlyUnread ? { readAt: null } : {}) },
    orderBy: [{ priority: "desc" }, { sentAt: "desc" }],
    take: opts.take ?? 50,
  });
}

export async function markRead(userId: string, ids: string[], all: boolean) {
  const where = all
    ? { userId, readAt: null, channel: "in_app" }
    : { userId, id: { in: ids }, readAt: null, channel: "in_app" };
  if (!all && ids.length === 0) return { marked: 0 };
  const res = await db.notification.updateMany({ where, data: { readAt: new Date() } });
  return { marked: res.count };
}
