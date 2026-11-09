/**
 * DB-backed, portal-scoped sessions (Stage 1) — SPEC §4 / ARCHITECTURE §2.2.
 * Opaque 256-bit token in an HttpOnly cookie; only sha256(token) stored.
 * Cookies: nec_pub (public) / nec_office (internal) — independent lifetimes.
 */
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { newOpaqueToken, tokenHash } from "@/lib/auth/tokens";

export type Portal = "public" | "office";

export interface DbSession {
  id: string;
  userId: string;
  portal: Portal;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
}

function cookieName(portal: Portal): string {
  return portal === "office" ? config.session.officeCookie : config.session.publicCookie;
}

function lifetimes(portal: Portal): { idleMs: number; absoluteMs: number } {
  return portal === "office"
    ? { idleMs: config.session.officeIdleMs, absoluteMs: config.session.officeAbsoluteMs }
    : { idleMs: config.session.publicIdleMs, absoluteMs: config.session.publicAbsoluteMs };
}

export async function createSessionRow(
  userId: string,
  portal: Portal,
  ip: string,
  userAgent: string,
): Promise<{ token: string; session: DbSession }> {
  const { idleMs, absoluteMs } = lifetimes(portal);
  const now = Date.now();
  const token = newOpaqueToken();
  const session = await db.session.create({
    data: {
      userId,
      portal,
      tokenHash: tokenHash(token),
      ip,
      userAgent,
      createdIp: ip,
      idleExpiresAt: new Date(now + idleMs),
      absoluteExpiresAt: new Date(now + absoluteMs),
    },
  });
  return { token, session };
}

export function sessionCookieOptions(portal: Portal) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: config.app.isProd,
    path: "/",
    name: cookieName(portal),
  };
}

export async function setSessionCookie(portal: Portal, token: string, absoluteMs: number) {
  const jar = await cookies();
  jar.set({ ...sessionCookieOptions(portal), value: token, maxAge: Math.floor(absoluteMs / 1000) });
}

export async function clearSessionCookie(portal: Portal) {
  const jar = await cookies();
  jar.set({ ...sessionCookieOptions(portal), value: "", maxAge: 0 });
}

/** Raw session lookup by cookie. Returns null for missing/expired/revoked. */
export async function findLiveSession(portal: Portal): Promise<{ session: DbSession; token: string } | null> {
  const jar = await cookies();
  const token = jar.get(cookieName(portal))?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: tokenHash(token) } });
  if (!session || session.portal !== portal) return null;
  const now = new Date();
  if (session.revokedAt) return null;
  if (session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) return null;
  return { session, token };
}

/** Slide the idle window (called on authenticated access). */
export async function touchSession(sessionId: string, portal: Portal): Promise<void> {
  const { idleMs } = lifetimes(portal);
  await db.session.update({
    where: { id: sessionId },
    data: { lastSeenAt: new Date(), idleExpiresAt: new Date(Date.now() + idleMs) },
  });
}

export async function revokeSessionById(sessionId: string, reason: string): Promise<void> {
  await db.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason.slice(0, 200) },
  });
}

export async function revokeAllSessionsForUser(
  userId: string,
  portal: Portal | "all",
  reason: string,
  exceptSessionId?: string,
): Promise<number> {
  const where: {
    userId: string;
    revokedAt: null;
    id?: { not: string };
    portal?: string;
  } = { userId, revokedAt: null };
  if (exceptSessionId) where.id = { not: exceptSessionId };
  if (portal !== "all") where.portal = portal;
  const res = await db.session.updateMany({
    where,
    data: { revokedAt: new Date(), revokedReason: reason.slice(0, 200) },
  });
  return res.count;
}
