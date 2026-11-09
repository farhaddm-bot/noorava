/**
 * Audit & monitoring (STAGE 6 §9) — audit explorer (Stage 1 viewer remains),
 * security events, failed operations, integration health, background job runs,
 * system health and backup status. Everything here is read-only aggregation;
 * access requires `system.health.view` (auditors get it read-only too).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const JOB_KINDS = [
  "recurring_charges", "message_dispatch", "task_escalation", "task_reminders",
  "cms_sweep", "ledger_sync", "campaign_sweep",
] as const;
export type JobKind = (typeof JOB_KINDS)[number];

// --- Job runs --------------------------------------------------------------------

export async function startJobRun(jobKind: JobKind, triggeredBy?: string | null) {
  return db.jobRun.create({ data: { jobKind, triggeredBy: triggeredBy ?? null } });
}

export async function finishJobRun(
  id: string,
  status: "success" | "failed",
  result?: unknown,
  error?: string,
) {
  return db.jobRun.update({
    where: { id },
    data: {
      status,
      finishedAt: new Date(),
      resultJson: result != null ? JSON.stringify(result) : null,
      error: error?.slice(0, 500) ?? null,
    },
  });
}

export async function listJobRuns(jobKind?: string, take = 50) {
  return db.jobRun.findMany({
    where: jobKind ? { jobKind } : {},
    orderBy: { startedAt: "desc" },
    take,
  });
}

/** Wraps a runner with JobRun bookkeeping. */
export async function runJob(
  jobKind: JobKind,
  runner: () => Promise<unknown>,
  triggeredBy?: string | null,
) {
  const run = await startJobRun(jobKind, triggeredBy);
  try {
    const result = await runner();
    await finishJobRun(run.id, "success", result);
    return { runId: run.id, ok: true, result };
  } catch (err) {
    const message = err instanceof Error ? err.message : "job failed";
    await finishJobRun(run.id, "failed", undefined, message);
    return { runId: run.id, ok: false, error: message };
  }
}

// --- Security & failed operations ---------------------------------------------------

export interface SecurityEventsQuery {
  hours?: number;
  take?: number;
}

/** Failed logins, lockouts, permission denials and failed ops in a window. */
export async function securityEvents(query: SecurityEventsQuery) {
  const since = new Date(Date.now() - (query.hours ?? 24) * 3600_000);
  const [failedLogins, denials, failedOps] = await Promise.all([
    db.auditLog.count({ where: { at: { gte: since }, action: { startsWith: "auth.login" }, success: false } }),
    db.auditLog.count({ where: { at: { gte: since }, action: "access.denied" } }),
    db.auditLog.count({ where: { at: { gte: since }, success: false, action: { not: { startsWith: "auth.login" } } } }),
  ]);
  const recent = await db.auditLog.findMany({
    where: { at: { gte: since }, OR: [{ success: false }, { action: "access.denied" }] },
    orderBy: { at: "desc" },
    take: query.take ?? 50,
    select: { id: true, at: true, action: true, entityType: true, actorUserId: true, ip: true, success: true, requestId: true },
  });
  const lockouts = await db.credential.count({ where: { lockedUntil: { gt: new Date() } } });
  const activeSessions = await db.session.count({ where: { revokedAt: null, absoluteExpiresAt: { gt: new Date() } } });
  return { window: { since, failedLogins, denials, failedOps, lockouts, activeSessions }, recent };
}

// --- Integration health --------------------------------------------------------------

export async function integrationHealth() {
  const [lastGatewayCallback, lastSms, lastEmail, gatewayFailureRate] = await Promise.all([
    db.paymentTransaction.findFirst({ orderBy: { initiatedAt: "desc" }, select: { status: true, initiatedAt: true } }),
    db.outboundMessage.findFirst({ where: { channel: "sms" }, orderBy: { createdAt: "desc" }, select: { status: true, createdAt: true } }),
    db.outboundMessage.findFirst({ where: { channel: "email" }, orderBy: { createdAt: "desc" }, select: { status: true, createdAt: true } }),
    db.paymentTransaction.count({ where: { status: { in: ["failed", "rejected"] } } }),
  ]);
  const totalGateway = await db.paymentTransaction.count();
  const [scheduledMessages, failedMessages] = await Promise.all([
    db.outboundMessage.count({ where: { status: "scheduled" } }),
    db.outboundMessage.count({ where: { status: "failed" } }),
  ]);
  return {
    paymentGateway: {
      lastCallback: lastGatewayCallback?.initiatedAt ?? null,
      lastStatus: lastGatewayCallback?.status ?? null,
      totalTransactions: totalGateway,
      failedTransactions: gatewayFailureRate,
    },
    sms: { mode: await import("@/modules/settings/settings.service").then((m) => m.getSettingRaw<string>("communication.sms_mode", "console")), lastMessage: lastSms, scheduled: null, failedCount: failedMessages },
    email: { mode: await import("@/modules/settings/settings.service").then((m) => m.getSettingRaw<string>("communication.email_mode", "console")), lastMessage: lastEmail, scheduled: null, failedCount: failedMessages },
    outbound: { scheduled: scheduledMessages, failed: failedMessages },
  };
}

// --- System health --------------------------------------------------------------------

export async function systemHealth() {
  const [userCount, activeStaff, pageCount, pageSize] = await Promise.all([
    db.user.count(),
    db.staffMembership.count({ where: { status: "active", deletedAt: null } }),
    db.$queryRaw<Array<{ page_count: number | bigint }>>`PRAGMA page_count;`.then((rows) => Number(rows[0]?.page_count ?? 0)).catch(() => null),
    db.$queryRaw<Array<{ page_size: number | bigint }>>`PRAGMA page_size;`.then((rows) => Number(rows[0]?.page_size ?? 0)).catch(() => null),
  ]);
  const dbSizeBytes = pageCount != null && pageSize != null ? pageCount * pageSize : null;
  const [auditLast24h, openTasks, overdueTasks, lastJob] = await Promise.all([
    db.auditLog.count({ where: { at: { gte: new Date(Date.now() - 86400_000) } } }),
    db.task.count({ where: { status: { in: ["todo", "in_progress", "blocked"] } } }),
    db.task.count({ where: { status: { in: ["todo", "in_progress", "blocked"] }, dueAt: { lt: new Date() } } }),
    db.jobRun.findFirst({ orderBy: { startedAt: "desc" }, select: { jobKind: true, status: true, startedAt: true } }),
  ]);
  return {
    uptime: process.uptime(),
    nodeVersion: process.version,
    dbSizeBytes,
    users: userCount,
    activeStaff,
    auditEvents24h: auditLast24h,
    tasks: { open: openTasks, overdue: overdueTasks },
    lastJob,
    memoryRssMb: Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10,
  };
}

// --- Backups -------------------------------------------------------------------------

export interface BackupRecordInput {
  kind: "db_full" | "db_incremental" | "files_full";
  storageLabel: string;
  sizeBytes?: number;
  checksum?: string;
  status?: "success" | "failed" | "unverified";
  startedAt?: string;
  finishedAt?: string;
  note?: string;
}

/** Ops record backups outside the app (DEPLOYMENT.md); this log makes them auditable. */
export async function recordBackup(input: BackupRecordInput, actor: { userId: string }, meta: RequestMeta) {
  const row = await db.backupLog.create({
    data: {
      kind: input.kind,
      storageLabel: input.storageLabel.trim(),
      sizeBytes: input.sizeBytes ?? null,
      checksum: input.checksum?.trim() || null,
      status: input.status ?? "success",
      startedAt: input.startedAt ? new Date(input.startedAt) : new Date(),
      finishedAt: input.finishedAt ? new Date(input.finishedAt) : new Date(),
      note: input.note?.trim() || null,
      recordedById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "monitoring.backup.recorded",
    entityType: "BackupLog", entityId: row.id,
    after: { kind: row.kind, status: row.status, storageLabel: row.storageLabel },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function listBackups(take = 20) {
  return db.backupLog.findMany({ orderBy: { startedAt: "desc" }, take });
}

export async function backupStatus() {
  const [last, lastSuccess, last30] = await Promise.all([
    db.backupLog.findFirst({ orderBy: { startedAt: "desc" } }),
    db.backupLog.findFirst({ where: { status: "success" }, orderBy: { startedAt: "desc" } }),
    db.backupLog.count({ where: { startedAt: { gte: new Date(Date.now() - 30 * 86400_000) } } }),
  ]);
  return { last, lastSuccess, last30Days: last30 };
}

// --- User / login activity ------------------------------------------------------------

export async function userActivity(hours = 24, take = 50) {
  const since = new Date(Date.now() - hours * 3600_000);
  const [logins, topActions] = await Promise.all([
    db.loginHistory.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take,
      include: { user: { select: { displayNameFa: true, email: true } } },
    }),
    db.auditLog.groupBy({
      by: ["action"],
      where: { at: { gte: since } },
      _count: { _all: true },
      orderBy: { _count: { action: "desc" } },
      take: 15,
    }),
  ]);
  return { logins, topActions: topActions.map((a) => ({ action: a.action, count: a._count._all })) };
}

/** §9 combined console payload (used by /office/monitoring). */
export async function monitoringConsole() {
  const [security, integrations, system, backups, jobs] = await Promise.all([
    securityEvents({ hours: 24, take: 30 }),
    integrationHealth(),
    systemHealth(),
    backupStatus(),
    listJobRuns(undefined, 25),
  ]);
  return { security, integrations, system, backups, jobs };
}

export function assertMonitoringAccess(actor: { permissions: Set<string> }) {
  if (!actor.permissions.has("system.health.view")) throw errors.permission();
  void audit;
}

export type { RequestMeta };
