/**
 * Task & workflow management (STAGE 6 §3) — reusable internal tasks linked to
 * any business entity (support cases, financial transactions, orders, campaigns,
 * internal operations). Statuses, priorities, comments, attachments (private
 * storage), reminders and deadline escalation with notification delivery.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextWorkflowTaskNo } from "@/modules/codes";
import { dispatchToUser } from "@/modules/notifications/center.service";
import { getSettingRaw } from "@/modules/settings/settings.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const TASK_STATUSES = ["todo", "in_progress", "blocked", "done", "cancelled"] as const;
export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** status transitions — done/cancelled are terminal. */
export const TASK_FLOW: Record<TaskStatus, TaskStatus[]> = {
  todo: ["in_progress", "cancelled", "done"],
  in_progress: ["blocked", "done", "cancelled", "todo"],
  blocked: ["in_progress", "cancelled", "done"],
  done: [],
  cancelled: [],
};

export interface TaskListQuery {
  q?: string;
  status?: string;
  priority?: string;
  assigneeUserId?: string;
  relatedEntityType?: string;
  overdue?: boolean;
  page?: number;
  pageSize?: number;
}

export async function listTasks(query: TaskListQuery) {
  const now = new Date();
  const where = {
    ...(query.status ? { status: query.status } : { status: { in: ["todo", "in_progress", "blocked"] } }),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.assigneeUserId ? { assigneeUserId: query.assigneeUserId } : {}),
    ...(query.relatedEntityType ? { relatedEntityType: query.relatedEntityType } : {}),
    ...(query.q ? { titleFa: { contains: query.q } } : {}),
    ...(query.overdue ? { dueAt: { lt: now }, status: { in: ["todo", "in_progress", "blocked"] } } : {}),
  };
  const [rows, total] = await Promise.all([
    db.task.findMany({
      where,
      include: {
        assigneeUser: { select: { id: true, displayNameFa: true } },
        creator: { select: { id: true, displayNameFa: true } },
        escalatedTo: { select: { id: true, displayNameFa: true } },
        _count: { select: { comments: true, attachments: true } },
      },
      orderBy: [{ priority: "desc" }, { dueAt: "asc" }],
      skip: ((query.page ?? 1) - 1) * (query.pageSize ?? 20),
      take: query.pageSize ?? 20,
    }),
    db.task.count({ where }),
  ]);
  return { rows, total };
}

export async function getTask(id: string) {
  const row = await db.task.findUnique({
    where: { id },
    include: {
      assigneeUser: { select: { id: true, displayNameFa: true } },
      creator: { select: { id: true, displayNameFa: true } },
      escalatedTo: { select: { id: true, displayNameFa: true } },
      comments: { include: { author: { select: { id: true, displayNameFa: true } } }, orderBy: { createdAt: "asc" } },
      attachments: { select: { id: true, name: true, mimeType: true, sizeBytes: true, createdAt: true } },
      reminders: { orderBy: { remindAt: "asc" } },
    },
  });
  if (!row) throw errors.notFound("Task not found");
  return row;
}

export interface TaskCreateInput {
  titleFa: string;
  descriptionFa?: string;
  assigneeUserId?: string;
  departmentId?: string;
  priority?: TaskPriority;
  dueAt?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  relatedLabel?: string;
}

export async function createTask(input: TaskCreateInput, actor: { userId: string }, meta: RequestMeta) {
  if (input.assigneeUserId) {
    const assignee = await db.user.findUnique({ where: { id: input.assigneeUserId } });
    if (!assignee || assignee.deletedAt || assignee.status !== "active") {
      throw errors.validation("مسئول وظیفه باید کاربر فعال باشد.");
    }
  }
  const row = await db.task.create({
    data: {
      taskNo: await nextWorkflowTaskNo(),
      titleFa: input.titleFa.trim(),
      descriptionFa: input.descriptionFa?.trim() || null,
      assigneeUserId: input.assigneeUserId || null,
      createdById: actor.userId,
      departmentId: input.departmentId || null,
      priority: input.priority ?? "normal",
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      relatedEntityType: input.relatedEntityType || null,
      relatedEntityId: input.relatedEntityId || null,
      relatedLabel: input.relatedLabel || null,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "task.created",
    entityType: "Task", entityId: row.id,
    after: { taskNo: row.taskNo, assigneeUserId: row.assigneeUserId, priority: row.priority },
    requestId: meta.requestId, ip: meta.ip,
  });
  if (row.assigneeUserId && row.assigneeUserId !== actor.userId) {
    await dispatchToUser(row.assigneeUserId, "task.assigned", {
      titleFa: `وظیفهٔ جدید: ${row.titleFa}`,
      bodyFa: `وظیفهٔ «${row.titleFa}» به شما واگذار شد.`,
      link: `/office/tasks?open=${row.id}`,
      entityType: "Task", entityId: row.id,
      priority: row.priority === "urgent" ? "urgent" : "normal",
    }, { actorUserId: actor.userId });
  }
  return row;
}

/** creator or assignee (or escalation target) may drive status; task.close for closing others' work. */
function canTransition(
  task: { createdById: string; assigneeUserId: string | null; escalatedToUserId: string | null },
  actor: { userId: string; permissions: Set<string> },
): boolean {
  if (task.createdById === actor.userId) return true;
  if (task.assigneeUserId === actor.userId) return true;
  if (task.escalatedToUserId === actor.userId) return true;
  return actor.permissions.has("task.close");
}

export async function transitionTask(
  id: string,
  toStatus: TaskStatus,
  actor: { userId: string; permissions: Set<string> },
  meta: RequestMeta,
) {
  const task = await db.task.findUnique({ where: { id } });
  if (!task) throw errors.notFound("Task not found");
  if (!TASK_FLOW[task.status as TaskStatus].includes(toStatus)) {
    throw errors.business(`گذار وضعیت «${task.status} → ${toStatus}» مجاز نیست.`, "این تغییر وضعیت مجاز نیست.");
  }
  if (!canTransition(task, actor)) {
    throw errors.permission("Only the creator, assignee, escalation target or task.close holders may update this task");
  }
  const now = new Date();
  const row = await db.task.update({
    where: { id },
    data: {
      status: toStatus,
      startedAt: toStatus === "in_progress" && !task.startedAt ? now : undefined,
      completedAt: toStatus === "done" ? now : toStatus === "todo" ? null : undefined,
      escalationLevel: toStatus === "done" || toStatus === "cancelled" ? 0 : undefined,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "task.status_changed",
    entityType: "Task", entityId: id,
    before: { status: task.status }, after: { status: toStatus },
    requestId: meta.requestId, ip: meta.ip,
  });
  // notify creator when assignee finishes
  if (toStatus === "done" && row.createdById !== actor.userId) {
    await dispatchToUser(row.createdById, "task.completed", {
      titleFa: `وظیفه انجام شد: ${row.titleFa}`,
      bodyFa: `«${row.taskNo}» توسط مسئول وظیفه کامل شد.`,
      link: `/office/tasks?open=${row.id}`, entityType: "Task", entityId: row.id,
    }, { actorUserId: actor.userId });
  }
  return row;
}

export async function reassignTask(id: string, assigneeUserId: string | null, actor: { userId: string }, meta: RequestMeta) {
  const task = await db.task.findUnique({ where: { id } });
  if (!task) throw errors.notFound("Task not found");
  if (assigneeUserId) {
    const assignee = await db.user.findUnique({ where: { id: assigneeUserId } });
    if (!assignee || assignee.deletedAt || assignee.status !== "active") {
      throw errors.validation("مسئول وظیفه باید کاربر فعال باشد.");
    }
  }
  const row = await db.task.update({ where: { id }, data: { assigneeUserId, status: task.status === "todo" ? "todo" : undefined } });
  await audit({
    actorUserId: actor.userId, action: "task.reassigned",
    entityType: "Task", entityId: id,
    before: { assigneeUserId: task.assigneeUserId }, after: { assigneeUserId },
    requestId: meta.requestId, ip: meta.ip,
  });
  if (assigneeUserId && assigneeUserId !== actor.userId) {
    await dispatchToUser(assigneeUserId, "task.assigned", {
      titleFa: `وظیفهٔ جدید: ${row.titleFa}`,
      bodyFa: `وظیفهٔ «${row.titleFa}» به شما واگذار شد.`,
      link: `/office/tasks?open=${row.id}`, entityType: "Task", entityId: row.id,
    }, { actorUserId: actor.userId });
  }
  return row;
}

export async function setPriority(
  id: string,
  priority: TaskPriority,
  actor: { userId: string; permissions: Set<string> },
  meta: RequestMeta,
) {
  const task = await db.task.findUnique({ where: { id } });
  if (!task) throw errors.notFound("Task not found");
  if (!canTransition(task, actor)) {
    throw errors.permission("Only the creator, assignee, escalation target or task.close holders may change priority");
  }
  const row = await db.task.update({ where: { id }, data: { priority } });
  await audit({
    actorUserId: actor.userId, action: "task.priority_changed",
    entityType: "Task", entityId: id, after: { priority },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Comments ------------------------------------------------------------------

export async function addComment(taskId: string, bodyFa: string, actor: { userId: string }, meta: RequestMeta) {
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task) throw errors.notFound("Task not found");
  if (!bodyFa.trim()) throw errors.validation("Comment body required");
  const row = await db.taskComment.create({
    data: { taskId, authorUserId: actor.userId, bodyFa: bodyFa.trim() },
  });
  await audit({
    actorUserId: actor.userId, action: "task.comment_added",
    entityType: "TaskComment", entityId: row.id, after: { taskId },
    requestId: meta.requestId, ip: meta.ip,
  });
  // notify everyone involved except the commenter (assignee + creator)
  const targets = Array.from(new Set([task.assigneeUserId, task.createdById].filter(Boolean))) as string[];
  for (const target of targets) {
    if (target === actor.userId) continue;
    await dispatchToUser(target, "task.commented", {
      titleFa: `یادداشت جدید روی وظیفه: ${task.titleFa}`,
      bodyFa: bodyFa.trim().slice(0, 140),
      link: `/office/tasks?open=${taskId}`, entityType: "Task", entityId: taskId,
    }, { actorUserId: actor.userId });
  }
  return { ...row, author: { id: actor.userId } };
}

// --- Reminders -------------------------------------------------------------------

export async function addReminder(taskId: string, remindAt: string, actor: { userId: string }, meta: RequestMeta) {
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task) throw errors.notFound("Task not found");
  const row = await db.taskReminder.create({
    data: { taskId, remindAt: new Date(remindAt), createdById: actor.userId },
  });
  await audit({
    actorUserId: actor.userId, action: "task.reminder_added",
    entityType: "TaskReminder", entityId: row.id, after: { remindAt: row.remindAt },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

/** Runner (monitor.job.run or lazy sweep): sends due reminders. */
export async function runDueReminders(triggeredBy?: string) {
  const due = await db.taskReminder.findMany({
    where: { sentAt: null, remindAt: { lte: new Date() } },
    include: { task: { include: { assigneeUser: true, creator: true } } },
    take: 200,
  });
  let sent = 0;
  for (const reminder of due) {
    const target = reminder.task.assigneeUserId ?? reminder.task.createdById;
    if (target) {
      await dispatchToUser(target, "task.reminder", {
        titleFa: `یادآور وظیفه: ${reminder.task.titleFa}`,
        bodyFa: `زمان رسیدگی به وظیفهٔ «${reminder.task.titleFa}» رسیده است.`,
        link: `/office/tasks?open=${reminder.taskId}`, entityType: "Task", entityId: reminder.taskId,
        priority: reminder.task.priority === "urgent" ? "urgent" : "normal",
      }, { actorUserId: triggeredBy ?? null });
    }
    await db.taskReminder.update({ where: { id: reminder.id }, data: { sentAt: new Date() } });
    sent += 1;
  }
  return { due: due.length, sent };
}

/** Escalation runner: overdue open tasks escalate one level toward a manager. */
export async function runEscalations(triggeredBy?: string) {
  const afterHours = await getSettingRaw<number>("tasks.escalation_after_hours", 24);
  const maxLevel = await getSettingRaw<number>("tasks.escalation_max_level", 3);
  const now = new Date();
  const overdue = await db.task.findMany({
    where: { status: { in: ["todo", "in_progress", "blocked"] }, dueAt: { lt: new Date(now.getTime() - afterHours * 3600_000) } },
    include: {
      assigneeUser: { include: { staffMembership: true } },
      escalatedTo: true,
    },
    take: 100,
  });
  let escalated = 0;
  for (const task of overdue) {
    if (task.escalationLevel >= maxLevel) continue;
    // escalation target: department manager user (first manager-role user in the assignee's department) → else creator
    let targetUserId: string | null = null;
    const deptId = task.assigneeUser?.staffMembership?.departmentId;
    if (deptId) {
      const manager = await db.user.findFirst({
        where: {
          status: "active", deletedAt: null,
          userRoles: { some: { role: { code: { in: ["SOCIAL_WORK_MANAGER", "FINANCE_MANAGER", "STORE_MANAGER", "EMPOWERMENT_MANAGER", "CEO"] } }, AND: [] } },
          staffMembership: { departmentId: deptId, status: { not: "ended" } },
        },
        select: { id: true },
      });
      targetUserId = manager?.id ?? null;
    }
    if (!targetUserId || targetUserId === task.escalatedToUserId) targetUserId = task.escalatedToUserId ?? task.createdById;
    const newLevel = task.escalationLevel + 1;
    await db.task.update({
      where: { id: task.id },
      data: { escalationLevel: newLevel, escalatedToUserId: targetUserId },
    });
    if (targetUserId) {
      await dispatchToUser(targetUserId, "task.escalated", {
        titleFa: `ارتقاء وظیفهٔ معوق: ${task.titleFa}`,
        bodyFa: `وظیفهٔ «${task.titleFa}» (${task.taskNo}) از موعد گذشته است — سطح ارتقاء ${newLevel}.`,
        link: `/office/tasks?open=${task.id}`, entityType: "Task", entityId: task.id,
        priority: "high",
      }, { actorUserId: triggeredBy ?? null });
    }
    escalated += 1;
  }
  return { overdue: overdue.length, escalated };
}

// --- Attachments (private storage) -------------------------------------------------

export async function addTaskAttachment(
  taskId: string,
  stored: { storagePath: string; mimeType: string; sizeBytes: number; checksum: string },
  name: string,
  actor: { userId: string; permissions: Set<string> },
  meta: RequestMeta,
) {
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task) throw errors.notFound("Task not found");
  if (!canTransition(task, actor)) throw errors.permission();
  const row = await db.taskAttachment.create({
    data: { taskId, name: name.slice(0, 160), storagePath: stored.storagePath, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes, checksum: stored.checksum, uploadedById: actor.userId },
  });
  await audit({
    actorUserId: actor.userId, action: "task.attachment_added",
    entityType: "TaskAttachment", entityId: row.id, after: { taskId },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

/**
 * Stream one task attachment. `taskId` is REQUIRED and must match the
 * attachment's parent task (S7-05: prevents an attachment-id enumeration
 * across tasks by a `task.view` holder who is not on this task).
 */
export async function readTaskAttachment(taskId: string, docId: string) {
  const doc = await db.taskAttachment.findUnique({ where: { id: docId }, include: { task: true } });
  if (!doc || doc.taskId !== taskId) throw errors.notFound("Attachment not found");
  const { readPrivateDocument } = await import("@/modules/documents/storage");
  return { doc, buffer: await readPrivateDocument(doc.storagePath) };
}
