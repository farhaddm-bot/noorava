/**
 * Notifications service (Stage 1) — in-app notifications for both portals.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";

export async function listNotifications(userId: string, onlyUnread: boolean, take = 50) {
  return db.notification.findMany({
    where: { userId, channel: "in_app", ...(onlyUnread ? { readAt: null } : {}) },
    orderBy: { sentAt: "desc" },
    take,
  });
}

export async function unreadCount(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function markRead(userId: string, ids: string[], all: boolean) {
  const where = all
    ? { userId, readAt: null }
    : { userId, id: { in: ids }, readAt: null };
  if (!all && ids.length === 0) throw errors.validation("ids or all required");
  const res = await db.notification.updateMany({ where, data: { readAt: new Date() } });
  return { marked: res.count };
}

export async function notify(
  userId: string,
  titleFa: string,
  bodyFa: string,
  opts?: { link?: string; entityType?: string; entityId?: string },
) {
  await db.notification.create({
    data: {
      userId,
      titleFa,
      bodyFa,
      link: opts?.link,
      entityType: opts?.entityType,
      entityId: opts?.entityId,
    },
  });
}
