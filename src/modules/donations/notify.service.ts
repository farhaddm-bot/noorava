/**
 * Fundraising notification dispatch (Stage 3 §10).
 *
 * Every event kind is fan-out per channel with a preference matrix:
 *   - in-app: Notification row (always available)
 *   - email / sms: OutboundMessage rows through the transport abstraction.
 *     Console transport (current mode, OD-04/OD-05) writes the message and
 *     marks it `sent`; a provider transport logs via the same interface.
 *
 * Donors manage per-kind toggles in the portal (DonorNotificationPreference);
 * without an explicit row the defaults are: in-app on, email/sms follow the
 * donor profile's coarse channels. Office events always reach the in-app inbox.
 */
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { notify } from "@/modules/identity/notifications.service";

export const NOTIFICATION_KINDS = [
  "donation_success",
  "donation_failed",
  "recurring_charge_success",
  "recurring_charge_failed",
  "recurring_paused",
  "campaign_progress",
  "campaign_completed",
  "case_funding_milestone",
  "sponsorship_milestone",
  "refund_update",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const DEFAULT_USER_PREFS: Record<NotificationKind, { in_app: boolean; sms: boolean; email: boolean }> = {
  donation_success: { in_app: true, sms: true, email: true },
  donation_failed: { in_app: true, sms: true, email: true },
  recurring_charge_success: { in_app: true, sms: false, email: true },
  recurring_charge_failed: { in_app: true, sms: true, email: true },
  recurring_paused: { in_app: true, sms: true, email: true },
  campaign_progress: { in_app: true, sms: false, email: true },
  campaign_completed: { in_app: true, sms: false, email: true },
  case_funding_milestone: { in_app: true, sms: false, email: true },
  sponsorship_milestone: { in_app: true, sms: false, email: true },
  refund_update: { in_app: true, sms: true, email: true },
};

export interface DispatchInput {
  kind: NotificationKind;
  userId?: string | null;
  donorProfileId?: string | null;
  sponsorId?: string | null;
  titleFa: string;
  bodyFa: string;
  link?: string;
  relatedType?: string;
  relatedId?: string;
}

interface ResolvedRecipient {
  userId: string;
  email: string | null;
  phone: string | null;
}

async function resolveRecipients(input: DispatchInput): Promise<ResolvedRecipient[]> {
  const users: ResolvedRecipient[] = [];
  if (input.userId) {
    const u = await db.user.findUnique({ where: { id: input.userId }, select: { id: true, email: true, phone: true, status: true } });
    if (u && u.status === "active") users.push({ userId: u.id, email: u.email, phone: u.phone });
  }
  if (input.donorProfileId) {
    const dp = await db.donorProfile.findUnique({
      where: { id: input.donorProfileId },
      select: { person: { select: { users: { select: { id: true, email: true, phone: true, status: true } } } } },
    });
    for (const u of dp?.person.users ?? []) {
      if (u.status === "active" && !users.some((x) => x.userId === u.id)) {
        users.push({ userId: u.id, email: u.email, phone: u.phone });
      }
    }
  }
  if (input.sponsorId) {
    const reps = await db.sponsorRepresentative.findMany({
      where: { sponsorId: input.sponsorId, status: "active", userId: { not: null } },
      select: { userId: true },
    });
    for (const rep of reps) {
      if (!rep.userId || users.some((x) => x.userId === rep.userId)) continue;
      const u = await db.user.findUnique({ where: { id: rep.userId }, select: { id: true, email: true, phone: true, status: true } });
      if (u && u.status === "active") users.push({ userId: u.id, email: u.email, phone: u.phone });
    }
  }
  return users;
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
    // Provider transports are not provisioned yet (OD-04/OD-05). Fail closed:
    // queue the row so nothing is silently lost, mark failed for visibility.
    await db.outboundMessage.create({
      data: { channel, recipient, kind, subjectFa, bodyFa, status: "failed", error: "provider transport not configured", userId, relatedType, relatedId },
    });
    return;
  }
  // Console transport: durable record + server log. No external side effects.
  await db.outboundMessage.create({
    data: { channel, recipient, kind, subjectFa, bodyFa, status: "sent", sentAt: new Date(), userId, relatedType, relatedId },
  });
  console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "outbound_message", channel, recipient, kind }));
}

/**
 * Fan one event out to its recipients respecting per-user preferences.
 * Never throws into business flows.
 */
export async function dispatchNotification(input: DispatchInput): Promise<void> {
  try {
    const recipients = await resolveRecipients(input);
    for (const r of recipients) {
      // Preference matrix (user-level row wins; defaults otherwise)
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
  } catch (err) {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "error",
        msg: "notification_dispatch_failed",
        kind: input.kind,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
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
