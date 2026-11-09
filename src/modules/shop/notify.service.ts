/**
 * Commerce & production notification dispatch (Stage 4).
 * Same fan-out model as the fundraising module (in-app + email/SMS through the
 * transport abstraction, console mode until a provider is chosen — OD-04/05).
 */
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { notify } from "@/modules/identity/notifications.service";

export const NOTIFICATION_KINDS = [
  // orders
  "order_paid",
  "order_failed",
  "order_status_changed",
  "order_shipped",
  "order_delivered",
  "order_cancelled",
  "return_update",
  // production & producers
  "production_task_assigned",
  "production_task_submitted",
  "production_task_feedback",
  "producer_portal_enabled",
  "payout_approved",
  "payout_paid",
  // inventory
  "low_stock_alert",
  // empowerment
  "program_enrollment",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const DEFAULT_USER_PREFS: Record<NotificationKind, { in_app: boolean; sms: boolean; email: boolean }> = {
  order_paid: { in_app: true, sms: true, email: true },
  order_failed: { in_app: true, sms: true, email: false },
  order_status_changed: { in_app: true, sms: false, email: true },
  order_shipped: { in_app: true, sms: true, email: true },
  order_delivered: { in_app: true, sms: false, email: true },
  order_cancelled: { in_app: true, sms: true, email: true },
  return_update: { in_app: true, sms: true, email: true },
  production_task_assigned: { in_app: true, sms: true, email: false },
  production_task_submitted: { in_app: true, sms: false, email: true },
  production_task_feedback: { in_app: true, sms: true, email: false },
  producer_portal_enabled: { in_app: true, sms: false, email: true },
  payout_approved: { in_app: true, sms: true, email: false },
  payout_paid: { in_app: true, sms: true, email: true },
  low_stock_alert: { in_app: true, sms: false, email: true },
  program_enrollment: { in_app: true, sms: false, email: true },
};

export interface DispatchInput {
  kind: NotificationKind;
  userId?: string | null;
  roleCodes?: string[]; // office fan-out (in-app only)
  titleFa: string;
  bodyFa: string;
  link?: string;
  relatedType?: string;
  relatedId?: string;
}

async function deliverOutbound(
  channel: "email" | "sms",
  recipient: string,
  kind: NotificationKind,
  subjectFa: string | null,
  bodyFa: string,
  userId: string | null,
  relatedType?: string,
  relatedId?: string,
): Promise<void> {
  const mode = channel === "email" ? config.transport.email : config.transport.sms;
  if (mode === "provider") {
    await db.outboundMessage.create({
      data: { channel, recipient, kind, subjectFa, bodyFa, status: "failed", error: "provider transport not configured", userId, relatedType, relatedId },
    });
    return;
  }
  await db.outboundMessage.create({
    data: { channel, recipient, kind, subjectFa, bodyFa, status: "sent", sentAt: new Date(), userId, relatedType, relatedId },
  });
  console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "outbound_message", channel, recipient, kind }));
}

/** Office-facing event: notify every user holding a role in codes (in-app only). */
export async function notifyRoleUsers(roleCodes: string[], titleFa: string, bodyFa: string, link?: string): Promise<number> {
  const users = await db.user.findMany({
    where: { status: "active", deletedAt: null, userRoles: { some: { role: { code: { in: roleCodes }, portal: "office" } } } },
    select: { id: true },
    take: 50,
  });
  for (const u of users) {
    await notify(u.id, titleFa, bodyFa, { link });
  }
  return users.length;
}

export async function dispatchNotification(input: DispatchInput): Promise<void> {
  try {
    const recipients: Array<{ userId: string; email: string | null; phone: string | null }> = [];
    if (input.userId) {
      const u = await db.user.findUnique({ where: { id: input.userId }, select: { id: true, email: true, phone: true, status: true } });
      if (u && u.status === "active") recipients.push({ userId: u.id, email: u.email, phone: u.phone });
    }
    for (const r of recipients) {
      let matrix = DEFAULT_USER_PREFS[input.kind];
      const prefRow = await db.donorNotificationPreference.findUnique({ where: { userId: r.userId } });
      if (prefRow) {
        try {
          const prefs = JSON.parse(prefRow.prefsJson) as Record<string, Partial<{ in_app: boolean; sms: boolean; email: boolean }>>;
          matrix = { ...matrix, ...(prefs[input.kind] ?? {}) };
        } catch {
          /* malformed prefs fall back to defaults */
        }
      }
      if (matrix.in_app) {
        await notify(r.userId, input.titleFa, input.bodyFa, { link: input.link, entityType: input.relatedType, entityId: input.relatedId });
      }
      if (matrix.email && r.email) {
        await deliverOutbound("email", r.email, input.kind, input.titleFa, input.bodyFa, r.userId, input.relatedType, input.relatedId);
      }
      if (matrix.sms && r.phone) {
        await deliverOutbound("sms", r.phone, input.kind, null, `${input.titleFa} — ${input.bodyFa}`, r.userId, input.relatedType, input.relatedId);
      }
    }
    // Office role fan-out (in-app only) — never for personal customer events.
    if (input.roleCodes?.length) {
      const users = await db.user.findMany({
        where: { status: "active", deletedAt: null, userRoles: { some: { role: { code: { in: input.roleCodes }, portal: "office" } } } },
        select: { id: true },
        take: 50,
      });
      for (const u of users) {
        await notify(u.id, input.titleFa, input.bodyFa, { link: input.link, entityType: input.relatedType, entityId: input.relatedId });
      }
    }
  } catch (err) {
    console.error(JSON.stringify({
      ts: new Date().toISOString(), level: "error", msg: "notification_dispatch_failed",
      kind: input.kind, error: err instanceof Error ? err.message : String(err),
    }));
  }
}
