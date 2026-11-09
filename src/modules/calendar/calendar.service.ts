/**
 * Calendar & scheduling (STAGE 6 §4) — meetings, appointments, beneficiary
 * visits, follow-ups, campaign/production schedules and internal reminders.
 * Persian (Jalali) presentation is a UI concern via lib/jalali; recurrence
 * expansion (daily/weekly/monthly with an end anchor) happens server-side.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextEventNo } from "@/modules/codes";
import { dispatchToUser } from "@/modules/notifications/center.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const EVENT_KINDS = [
  "meeting", "appointment", "beneficiary_visit", "follow_up", "campaign", "production", "reminder", "internal",
] as const;
export const EVENT_STATUSES = ["planned", "confirmed", "done", "cancelled"] as const;
export const RECURRENCES = ["none", "daily", "weekly", "monthly"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export type EventStatus = (typeof EVENT_STATUSES)[number];

export interface EventListQuery {
  kind?: string;
  status?: string;
  from?: string; // ISO date
  to?: string;
  mine?: boolean;
  userId?: string;
}

export async function listEvents(query: EventListQuery, viewerId?: string) {
  const from = query.from ? new Date(query.from) : undefined;
  const to = query.to ? new Date(query.to) : undefined;
  const where = {
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(from || to
      ? {
          startAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {}),
    ...(query.mine && viewerId
      ? { OR: [{ organizerUserId: viewerId }, { attendees: { some: { userId: viewerId } } }] }
      : query.userId
        ? { OR: [{ organizerUserId: query.userId }, { attendees: { some: { userId: query.userId } } }] }
        : {}),
  };
  return db.calendarEvent.findMany({
    where,
    include: {
      organizer: { select: { id: true, displayNameFa: true } },
      attendees: { include: { user: { select: { id: true, displayNameFa: true } } } },
      location: { select: { id: true, nameFa: true } },
    },
    orderBy: { startAt: "asc" },
    take: 400,
  });
}

export interface EventInput {
  kind: EventKind;
  titleFa: string;
  descriptionFa?: string;
  startAt: string;
  endAt?: string;
  allDay?: boolean;
  locationFa?: string;
  locationId?: string;
  attendeeUserIds?: string[];
  relatedEntityType?: string;
  relatedEntityId?: string;
  recurrence?: (typeof RECURRENCES)[number];
  recurrenceUntil?: string;
}

function expandSeries(input: EventInput): Array<{ startAt: Date; endAt: Date | null }> {
  const start = new Date(input.startAt);
  const end = input.endAt ? new Date(input.endAt) : null;
  const until = input.recurrenceUntil ? new Date(input.recurrenceUntil) : null;
  const recurrence = input.recurrence ?? "none";
  if (recurrence === "none" || !until) return [{ startAt: start, endAt: end }];
  const series: Array<{ startAt: Date; endAt: Date | null }> = [];
  const cursor = new Date(start);
  // hard cap: at most 90 occurrences (safety bound)
  for (let i = 0; i < 90 && cursor <= until; i += 1) {
    const seriesEnd = end && end > start ? new Date(end.getTime() + (cursor.getTime() - start.getTime())) : null;
    series.push({ startAt: new Date(cursor), endAt: seriesEnd });
    if (recurrence === "daily") cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (recurrence === "weekly") cursor.setUTCDate(cursor.getUTCDate() + 7);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return series;
}

export async function createEvent(input: EventInput, actor: { userId: string }, meta: RequestMeta) {
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) throw errors.validation("startAt is required");
  const end = input.endAt ? new Date(input.endAt) : null;
  if (end && end < start) throw errors.validation("پایان رویداد نمی‌تواند قبل از شروع باشد.");
  if (input.locationId) {
    const loc = await db.orgLocation.findUnique({ where: { id: input.locationId } });
    if (!loc) throw errors.validation("Unknown location");
  }
  const attendees = Array.from(new Set(input.attendeeUserIds ?? [])).filter((id) => id !== actor.userId);
  for (const attendeeId of attendees) {
    const u = await db.user.findUnique({ where: { id: attendeeId } });
    if (!u || u.deletedAt || u.status !== "active") throw errors.validation("شرکت‌کننده باید کاربر فعال باشد.");
  }
  const series = expandSeries(input);
  const created: Array<{ id: string; eventNo: string; startAt: Date }> = [];
  for (const occurrence of series) {
    const row = await db.calendarEvent.create({
      data: {
        eventNo: await nextEventNo(),
        kind: input.kind,
        titleFa: input.titleFa.trim(),
        descriptionFa: input.descriptionFa?.trim() || null,
        startAt: occurrence.startAt,
        endAt: occurrence.endAt,
        allDay: input.allDay === true,
        locationFa: input.locationFa?.trim() || null,
        locationId: input.locationId || null,
        organizerUserId: actor.userId,
        relatedEntityType: input.relatedEntityType || null,
        relatedEntityId: input.relatedEntityId || null,
        recurrence: input.recurrence ?? "none",
        recurrenceUntil: input.recurrenceUntil ? new Date(input.recurrenceUntil) : null,
        attendees: { create: attendees.map((userId) => ({ userId })) },
      },
      include: { attendees: true },
    });
    created.push({ id: row.id, eventNo: row.eventNo, startAt: row.startAt });
  }
  await audit({
    actorUserId: actor.userId, action: "calendar.event.created",
    entityType: "CalendarEvent", entityId: created[0]?.id,
    after: { kind: input.kind, titleFa: input.titleFa, occurrences: series.length },
    requestId: meta.requestId, ip: meta.ip,
  });
  // notify attendees of the first occurrence
  for (const attendeeId of attendees) {
    await dispatchToUser(attendeeId, "calendar.invited", {
      titleFa: `دعوت به رویداد: ${input.titleFa}`,
      bodyFa: `زمان: ${start.toLocaleString("fa-IR")} — شما به این رویداد دعوت شده‌اید.`,
      link: `/office/calendar`, entityType: "CalendarEvent", entityId: created[0]?.id,
    }, { actorUserId: actor.userId });
  }
  return { created, count: created.length };
}

export async function updateEventStatus(
  id: string,
  status: EventStatus,
  actor: { userId: string },
  meta: RequestMeta,
) {
  const row = await db.calendarEvent.update({ where: { id }, data: { status } });
  await audit({
    actorUserId: actor.userId, action: "calendar.event.status",
    entityType: "CalendarEvent", entityId: id, after: { status },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function respondToInvite(eventId: string, response: "accepted" | "declined" | "pending", actor: { userId: string }, meta: RequestMeta) {
  const row = await db.calendarAttendee.update({
    where: { eventId_userId: { eventId, userId: actor.userId } },
    data: { response },
  });
  await audit({
    actorUserId: actor.userId, action: "calendar.invite.responded",
    entityType: "CalendarAttendee", entityId: row.id, after: { response },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

/** KPI strip for the calendar page. */
export async function calendarSummary(viewerId?: string) {
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weekEnd = new Date(dayStart.getTime() + 7 * 86400_000);
  const [today, upcoming, byKind] = await Promise.all([
    db.calendarEvent.count({
      where: {
        startAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86400_000) },
        status: { in: ["planned", "confirmed"] },
        ...(viewerId ? { OR: [{ organizerUserId: viewerId }, { attendees: { some: { userId: viewerId } } }] } : {}),
      },
    }),
    db.calendarEvent.count({
      where: { startAt: { gte: dayStart, lt: weekEnd }, status: { in: ["planned", "confirmed"] } },
    }),
    db.calendarEvent.groupBy({ by: ["kind"], _count: { _all: true }, where: { status: { in: ["planned", "confirmed"] } } }),
  ]);
  return { today, upcomingWeek: upcoming, byKind: byKind.map((k) => ({ kind: k.kind, count: k._count._all })) };
}
