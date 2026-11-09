/**
 * Centralized audit logging (Stage 1) — append-only (SPEC §9, RBAC §1.5).
 * Records actor, action, resource, before/after, IP, correlation id, outcome.
 * Never stores passwords, tokens, or sensitive personal values: values pass
 * through the log scrubber and explicit redaction keys.
 */
import { db } from "@/lib/db";
import { scrub } from "@/lib/log";
import type { Prisma } from "@prisma/client";

const REDACTED = "[redacted]";
const REDACT_KEYS = /^(password|passwordhash|newpassword|oldpassword|token|secret|mfasecret|otp|code)$/i;

function redactDeep(value: unknown): unknown {
  if (value == null) return null;
  if (typeof value !== "object") return typeof value === "string" ? scrub(value) : value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = REDACT_KEYS.test(k) ? REDACTED : redactDeep(v);
  }
  return out;
}

export interface AuditInput {
  actorUserId?: string | null;
  roleSnapshot?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  success?: boolean;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

/** Best-effort append: audit failures are logged but never break business flows.
 *  `client` lets transactional callers append through the SAME transaction
 *  connection (a global-db write inside an open SQLite transaction would block
 *  on the write lock and expire the interactive transaction — S7 fix). */
export async function audit(input: AuditInput, client?: Prisma.TransactionClient | typeof db): Promise<void> {
  try {
    await (client ?? db).auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        roleSnapshot: input.roleSnapshot ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        beforeJson: input.before !== undefined ? JSON.stringify(redactDeep(input.before)) : null,
        afterJson: input.after !== undefined ? JSON.stringify(redactDeep(input.after)) : null,
        success: input.success ?? true,
        requestId: input.requestId ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent?.slice(0, 400) ?? null,
      },
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "error",
        msg: "audit_write_failed",
        action: input.action,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

/** Convenience wrappers for auth events (SECURITY §8 requires these). */
export const auditAuth = {
  loginSuccess: (i: Omit<AuditInput, "action" | "entityType" | "success">) =>
    audit({ ...i, action: "auth.login.success", entityType: "User", entityId: i.entityId ?? i.actorUserId ?? null, success: true }),
  loginFailure: (i: Omit<AuditInput, "action" | "entityType" | "success"> & { reason: string }) =>
    audit({ ...i, action: `auth.login.failed:${i.reason}`, entityType: "User", success: false }),
  logout: (i: Omit<AuditInput, "action" | "entityType" | "success">) =>
    audit({ ...i, action: "auth.logout", entityType: "User", entityId: i.actorUserId ?? null, success: true }),
  sessionRevoked: (i: Omit<AuditInput, "action" | "entityType" | "success"> & { targetUserId: string }) =>
    audit({ ...i, action: "auth.session.revoked", entityType: "Session", entityId: i.targetUserId, success: true }),
};
