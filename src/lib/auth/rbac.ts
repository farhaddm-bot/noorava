/**
 * RBAC engine (Stage 1) — deny by default; portal-scoped role resolution;
 * granular permission checks; scope metadata for record-level filters.
 * Nothing is protected by menu visibility: pages AND APIs call these checks.
 */
import { cache } from "react";
import { db } from "@/lib/db";
import type { Portal } from "@/lib/auth/session";
import { findLiveSession, touchSession } from "@/lib/auth/session";

export interface ActorRole {
  id: string;
  code: string;
  nameFa: string;
  scopeType: string; // global | department | assigned | own
  scopeId: string;
}

export interface Actor {
  sessionId: string;
  portal: Portal;
  userId: string;
  displayNameFa: string;
  email: string | null;
  phone: string | null;
  status: string;
  roles: ActorRole[];
  permissions: Set<string>;
  staff: {
    membershipId: string;
    employeeNo: string;
    departmentId: string | null;
    departmentNameFa: string | null;
    status: string;
  } | null;
}

/**
 * Resolve the current actor for a portal. `cache()`d per request so layouts,
 * pages and nested server components resolve once.
 */
export const getActor = cache(async (portal: Portal): Promise<Actor | null> => {
  const live = await findLiveSession(portal);
  if (!live) return null;
  const user = await db.user.findUnique({
    where: { id: live.session.userId },
    include: {
      staffMembership: { include: { department: true } },
      userRoles: {
        where: { AND: [{ OR: [{ validTo: null }, { validTo: { gt: new Date() } }] }, { validFrom: { lte: new Date() } }] },
        include: { role: { include: { permissions: { include: { permission: true } } } } },
      },
    },
  });
  if (!user || user.status !== "active" || user.deletedAt) return null;

  const portalRoles = user.userRoles.filter((ur) => ur.role.portal === portal);
  const roles: ActorRole[] = portalRoles.map((ur) => ({
    id: ur.roleId,
    code: ur.role.code,
    nameFa: ur.role.nameFa,
    scopeType: ur.scopeType,
    scopeId: ur.scopeId,
  }));
  const permissions = new Set<string>();
  for (const ur of portalRoles) {
    for (const rp of ur.role.permissions) permissions.add(rp.permission.code);
  }

  const staff =
    user.staffMembership && user.staffMembership.status !== "ended" && !user.staffMembership.deletedAt
      ? {
          membershipId: user.staffMembership.id,
          employeeNo: user.staffMembership.employeeNo,
          departmentId: user.staffMembership.departmentId,
          departmentNameFa: user.staffMembership.department?.nameFa ?? null,
          status: user.staffMembership.status,
        }
      : null;

  // Slide idle window (best-effort; failures never break the request)
  touchSession(live.session.id, portal).catch(() => undefined);

  return {
    sessionId: live.session.id,
    portal,
    userId: user.id,
    displayNameFa: user.displayNameFa,
    email: user.email,
    phone: user.phone,
    status: user.status,
    roles,
    permissions,
    staff,
  };
});

export function hasPermission(actor: Actor | null, code: string): boolean {
  if (!actor) return false;
  return actor.permissions.has(code);
}

export function hasAnyPermission(actor: Actor | null, codes: string[]): boolean {
  return codes.some((c) => hasPermission(actor, c));
}

/** True when the actor holds the role in this portal. */
export function hasRole(actor: Actor | null, code: string): boolean {
  return actor?.roles.some((r) => r.code === code) ?? false;
}

/**
 * Department scope ids the actor can exercise `code` within.
 * global scope -> "*" (all); department roles -> their scopeIds.
 */
export function departmentScope(actor: Actor, code: string): "*" | string[] {
  const rows = actor.roles.filter(
    (r) => actor.permissions.has(code) && (r.scopeType === "global" || r.scopeType === "department"),
  );
  if (rows.some((r) => r.scopeType === "global")) return "*";
  const ids = rows.map((r) => r.scopeId).filter(Boolean);
  return ids.length ? ids : [];
}

/** Login-page helpers */
export function roleSnapshot(actor: Actor | null): string {
  return actor ? actor.roles.map((r) => r.code).join(",") : "";
}
