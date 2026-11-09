/**
 * Route guards (Stage 1) — API + server-component flavors.
 * API: authenticate() then requirePermission() — throws AppError (envelope).
 * Pages: requireActorPage()/requirePermissionPage() — redirects.
 * Denials of mutating permission checks are audit-logged by callers.
 */
import { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { AppError, errors } from "@/lib/errors";
import { getActor, hasPermission, type Actor } from "@/lib/auth/rbac";
import type { Portal } from "@/lib/auth/session";

/** API guard: portal-scoped actor or 401/401 PORTAL_MISMATCH. */
export async function authenticateApi(portal: Portal): Promise<Actor> {
  const actor = await getActor(portal);
  if (!actor) {
    // Distinguish "no session at all" from "wrong portal session"
    const other = await getActor(portal === "office" ? "public" : "office");
    if (other) throw errors.portalMismatch();
    throw errors.unauthenticated();
  }
  return actor;
}

/**
 * API guard: permission or 403. Every denial is audit-logged (actor, permission,
 * requestId, IP) — required by the owner's STAGE 1 audit checklist and SECURITY §3.
 */
export async function requirePermissionApi(req: NextRequest, actor: Actor, code: string): Promise<void> {
  if (!hasPermission(actor, code)) {
    const { audit } = await import("@/modules/identity/audit.service");
    const { getClientIp, getUserAgent } = await import("@/lib/http");
    await audit({
      actorUserId: actor.userId,
      roleSnapshot: actor.roles.map((r) => r.code).join(","),
      action: "access.denied",
      entityType: "Permission",
      entityId: code,
      success: false,
      requestId: req.headers.get("x-request-id"),
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    throw new AppError(
      "PERMISSION_DENIED",
      `Missing permission ${code}`,
      "شما دسترسی لازم برای این عملیات را ندارید.",
    );
  }
}

/** Page guard: actor or redirect to the portal login. */
export async function requireActorPage(portal: Portal, nextPath: string): Promise<Actor> {
  const actor = await getActor(portal);
  if (!actor) {
    redirect(portal === "office" ? `/office/login?next=${encodeURIComponent(nextPath)}` : `/login?next=${encodeURIComponent(nextPath)}`);
  }
  return actor!;
}

/** Page guard: actor must hold the permission, else office 403. */
export async function requirePermissionPage(portal: Portal, nextPath: string, code: string): Promise<Actor> {
  const actor = await requireActorPage(portal, nextPath);
  if (!hasPermission(actor, code)) {
    redirect(portal === "office" ? "/office/403" : "/403");
  }
  return actor;
}

/** Guest-only page guard (login/register): signed users go to their portal home. */
export async function requireGuestPage(portal: Portal): Promise<void> {
  const actor = await getActor(portal);
  if (actor) {
    redirect(portal === "office" ? "/office" : "/account");
  }
}
