/**
 * Authentication service (Stage 1) — the security backbone.
 * Registration, dual-portal login (with lockout + MFA), logout, password
 * change/reset, email verification, TOTP MFA enrollment, login history.
 * All flows write LoginHistory rows and audit events; no insecure shortcuts.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { config } from "@/lib/config";
import { hashPassword, verifyPassword, dummyVerify, passwordPolicyError, needsRehash } from "@/lib/auth/password";
import { verifyTotp, generateTotpSecret, otpauthUri } from "@/lib/auth/totp";
import { tokenHash, newOpaqueToken } from "@/lib/auth/tokens";
import { createSessionRow, setSessionCookie, clearSessionCookie, revokeAllSessionsForUser } from "@/lib/auth/session";
import type { Portal } from "@/lib/auth/session";
import { audit, auditAuth } from "@/modules/identity/audit.service";
import { normalizeFaDigits } from "@/lib/jalali";

export interface RequestMeta {
  ip: string;
  userAgent: string;
  requestId: string;
}

export interface LoginResult {
  ok: true;
  userId: string;
  mfaRequired?: boolean;
  mfaPendingUserId?: string;
}

const PHONE_RE = /^09\d{9}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function normalizeIdentity(raw: string): { email?: string; phone?: string } {
  const v = raw.trim();
  if (EMAIL_RE.test(v)) return { email: v.toLowerCase() };
  const phone = normalizeFaDigits(v).replace(/[\s-]/g, "");
  if (PHONE_RE.test(phone)) return { phone };
  return {};
}

function lockDuration(failedAttempts: number): number {
  const exp = Math.max(0, failedAttempts - config.lockout.maxAttempts);
  const minutes = Math.min(
    config.lockout.maxLockMinutes,
    config.lockout.baseLockMinutes * 2 ** exp,
  );
  return minutes * 60_000;
}

async function recordLoginHistory(
  userId: string | null,
  attemptedId: string,
  portal: Portal,
  success: boolean,
  reason: string,
  meta: RequestMeta,
) {
  await db.loginHistory.create({
    data: {
      userId,
      attemptedId: attemptedId.toLowerCase().slice(0, 200),
      portal,
      success,
      reason,
      ip: meta.ip,
      userAgent: meta.userAgent,
    },
  });
}

// ---------------------------------------------------------------------------
// Registration (public portal)
// ---------------------------------------------------------------------------
export interface RegisterInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  accountKind: "DONOR" | "CUSTOMER" | "BENEFICIARY";
}

export async function registerPublicUser(input: RegisterInput, meta: RequestMeta) {
  const email = input.email.trim().toLowerCase();
  const existing = await db.user.findFirst({
    where: { OR: [{ email }, ...(input.phone ? [{ phone: input.phone }] : [])] },
  });
  if (existing) {
    throw errors.conflict(
      "Email or phone already registered",
      "این ایمیل یا شماره قبلاً ثبت شده است.",
    );
  }
  const policyError = passwordPolicyError(input.password);
  if (policyError) throw errors.validation(policyError, [
    { field: "password", rule: "policy", expected: "letters+digits, >=10" },
  ]);

  const person = await db.person.create({
    data: {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email,
      phone: input.phone,
      dedupKey: `person:${crypto.randomUUID()}`,
    },
  });
  const user = await db.user.create({
    data: {
      personId: person.id,
      email,
      phone: input.phone,
      displayNameFa: `${person.firstName} ${person.lastName}`.trim(),
      status: "active",
    },
  });
  await db.credential.create({
    data: { userId: user.id, passwordHash: await hashPassword(input.password) },
  });
  const role = await db.role.findUnique({ where: { code: input.accountKind } });
  if (role) {
    await db.userRole.create({ data: { userId: user.id, roleId: role.id, scopeType: "global" } });
  }
  // Email verification token (console transport returns it; provider mode sends it)
  const token = newOpaqueToken();
  await db.verificationToken.create({
    data: {
      userId: user.id,
      identifier: email,
      kind: "email_verify",
      tokenHash: tokenHash(token),
      expiresAt: new Date(Date.now() + config.verification.emailVerifyMinutes * 60_000),
    },
  });
  await db.notification.create({
    data: {
      userId: user.id,
      titleFa: "خوش آمدید 🌱",
      bodyFa: "حساب شما ساخته شد. ایمیل خود را تأیید کنید تا همه امکانات پرتال فعال شود.",
      link: "/account",
    },
  });
  await audit({
    actorUserId: user.id,
    action: "auth.register",
    entityType: "User",
    entityId: user.id,
    after: { email: user.email, accountKind: input.accountKind },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  if (!config.app.isProd) {
    // Dev only: the token is returned so local flows/testing work without a provider.
    return { userId: user.id, verifyToken: token };
  }
  // Production: NEVER expose the token in the HTTP response (S7-01 hardening).
  // It is delivered through the communication-center seam (console transport
  // logs it server-side; a real provider plugs in via D-033 unchanged).
  await deliverAuthToken(user, token, "email_verify", meta);
  return { userId: user.id, verifyToken: undefined };
}

/**
 * Deliver an auth token (password reset / email verification) through the
 * communication center (Stage 6) — NEVER through the HTTP response body.
 * Dynamic import avoids a module cycle (communication.service imports this
 * module's RequestMeta type). Best-effort: delivery failures are audited, the
 * VerificationToken row stays retrievable for the operator via the console log.
 */
async function deliverAuthToken(
  user: { id: string; email: string | null; phone: string | null },
  token: string,
  kind: "password_reset" | "email_verify",
  meta: RequestMeta,
): Promise<void> {
  try {
    const { sendViaProvider } = await import("@/modules/communication/communication.service");
    const recipient = user.email ?? user.phone;
    if (!recipient?.trim()) return;
    const channel = user.email ? "email" : "sms";
    const isReset = kind === "password_reset";
    const base = config.app.publicBaseUrl;
    const body = isReset
      ? `برای بازیابی رمز عبور از پیوند زیر استفاده کنید (مهلت ${config.verification.passwordResetMinutes} دقیقه):\n${base}/reset-password?token=${token}`
      : `برای تأیید حساب خود از پیوند زیر استفاده کنید:\n${base}/verify-email?token=${token}`;
    await sendViaProvider(channel, recipient, {
      kind: `auth.${kind}`,
      subjectFa: isReset ? "بازیابی رمز عبور — نور احسان فاطمی" : "تأیید حساب — نور احسان فاطمی",
      bodyFa: body,
      userId: user.id,
      relatedType: "User",
      relatedId: user.id,
    });
  } catch {
    await audit({
      action: "auth.token.delivery_failed",
      entityType: "User",
      entityId: user.id,
      success: false,
      requestId: meta.requestId,
      ip: meta.ip,
    }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// Login (both portals)
// ---------------------------------------------------------------------------
export async function login(
  rawIdentity: string,
  password: string,
  portal: Portal,
  totpCode: string | undefined,
  meta: RequestMeta,
): Promise<LoginResult> {
  const normalized = normalizeIdentity(rawIdentity);
  const attemptedId = rawIdentity.trim().toLowerCase();

  const failLogin = async (userId: string | null, reason: string) => {
    await recordLoginHistory(userId, attemptedId, portal, false, reason, meta);
    await auditAuth.loginFailure({
      actorUserId: userId,
      entityId: userId,
      reason,
      requestId: meta.requestId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  };

  if (!normalized.email && !normalized.phone) {
    await dummyVerify();
    await failLogin(null, "bad_identity_format");
    throw errors.invalidCredentials();
  }

  const user = normalized.email
    ? await db.user.findUnique({ where: { email: normalized.email } })
    : await db.user.findUnique({ where: { phone: normalized.phone } });

  if (!user) {
    await dummyVerify();
    await failLogin(null, "unknown_account");
    throw errors.invalidCredentials();
  }

  const credential = await db.credential.findUnique({ where: { userId: user.id } });
  if (!credential) {
    await dummyVerify();
    await failLogin(user.id, "no_credential");
    throw errors.invalidCredentials();
  }

  // Account-level states
  if (user.status === "disabled") {
    await failLogin(user.id, "disabled");
    throw errors.business("Account disabled", "حساب شما غیرفعال شده است. با پشتیبانی تماس بگیرید.");
  }
  if (user.status === "locked" || (credential.lockedUntil && credential.lockedUntil > new Date())) {
    await failLogin(user.id, "locked");
    throw errors.accountLocked(
      "Account locked due to failed attempts",
      "حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شده است. بعداً تلاش کنید.",
    );
  }

  const passwordOk = await verifyPassword(credential.passwordHash, password);
  if (!passwordOk) {
    const failed = credential.failedAttempts + 1;
    const locked = failed >= config.lockout.maxAttempts;
    await db.credential.update({
      where: { userId: user.id },
      data: {
        failedAttempts: failed,
        lockedUntil: locked ? new Date(Date.now() + lockDuration(failed)) : null,
      },
    });
    await failLogin(user.id, locked ? "locked_out_now" : "bad_password");
    if (locked) {
      throw errors.accountLocked(
        "Account locked due to failed attempts",
        "حساب شما به دلیل تلاش‌های ناموفق موقتاً قفل شد. ۱۵ دقیقه بعد تلاش کنید.",
      );
    }
    throw errors.invalidCredentials();
  }

  // Transparent parameter upgrade: re-hash if the stored hash drifted from the
  // current OWASP parameters (never blocks a successful login — S7 hardening).
  if (passwordOk && needsRehash(credential.passwordHash)) {
    try {
      await db.credential.update({
        where: { userId: user.id },
        data: { passwordHash: await hashPassword(password) },
      });
      await audit({ actorUserId: user.id, action: "auth.password.rehashed", entityType: "User", entityId: user.id, requestId: meta.requestId, ip: meta.ip });
    } catch {
      /* upgrade is best-effort — next successful login retries */
    }
  }

  // Office portal requires an active organizational membership (SPEC §4)
  if (portal === "office") {
    const membership = await db.staffMembership.findUnique({ where: { userId: user.id } });
    if (!membership || membership.status !== "active" || membership.deletedAt) {
      await failLogin(user.id, membership ? `membership_${membership.status}` : "no_membership");
      throw errors.portalMismatch(
        "No active organizational membership for office portal",
        "این حساب عضویت سازمانی فعال ندارد و فقط می‌تواند از پرتال عمومی استفاده کند.",
      );
    }
  }

  // MFA second factor
  if (user.mfaEnabled && user.mfaSecret) {
    if (!totpCode) {
      await recordLoginHistory(user.id, attemptedId, portal, false, "mfa_required", meta);
      return { ok: true, userId: user.id, mfaRequired: true, mfaPendingUserId: user.id };
    }
    if (!verifyTotp(user.mfaSecret, totpCode)) {
      await failLogin(user.id, "mfa_failed");
      throw errors.mfaInvalid();
    }
  }

  // Success: reset counters, rotate session (new row), stamp lastLoginAt
  await db.credential.update({
    where: { userId: user.id },
    data: { failedAttempts: 0, lockedUntil: null },
  });
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const { token, session } = await createSessionRow(user.id, portal, meta.ip, meta.userAgent);
  await setSessionCookie(portal, token, session.absoluteExpiresAt.getTime() - Date.now());
  await recordLoginHistory(user.id, attemptedId, portal, true, "ok", meta);
  const roles = await db.userRole.findMany({
    where: { userId: user.id },
    include: { role: true },
  });
  await auditAuth.loginSuccess({
    actorUserId: user.id,
    entityId: user.id,
    after: { portal, roles: roles.map((r) => r.role.code).join(",") },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ok: true, userId: user.id };
}

// ---------------------------------------------------------------------------
// Logout / sessions
// ---------------------------------------------------------------------------
export async function logoutCurrent(portal: Portal, userId: string, sessionId: string, meta: RequestMeta) {
  await revokeCurrentSessionRow(sessionId);
  await clearSessionCookie(portal);
  await auditAuth.logout({
    actorUserId: userId,
    entityId: userId,
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
}

async function revokeCurrentSessionRow(sessionId: string) {
  await db.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: "logout" },
  });
}

// ---------------------------------------------------------------------------
// Password change / reset
// ---------------------------------------------------------------------------
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  sessionId: string,
  meta: RequestMeta,
) {
  const credential = await db.credential.findUnique({ where: { userId } });
  if (!credential) throw errors.notFound("Credential missing");
  if (!(await verifyPassword(credential.passwordHash, currentPassword))) {
    await audit({
      actorUserId: userId,
      action: "auth.password.change",
      entityType: "User",
      entityId: userId,
      success: false,
      requestId: meta.requestId,
      ip: meta.ip,
    });
    throw errors.invalidCredentials();
  }
  const policyError = passwordPolicyError(newPassword);
  if (policyError) throw errors.validation(policyError, [{ field: "newPassword", rule: "policy" }]);
  await db.credential.update({
    where: { userId },
    data: {
      passwordHash: await hashPassword(newPassword),
      failedAttempts: 0,
      lockedUntil: null,
      lastChangedAt: new Date(),
    },
  });
  // Revoke other sessions in both portals (password is shared across portals)
  await revokeAllSessionsForUser(userId, "all", "password_changed", sessionId);
  await audit({
    actorUserId: userId,
    action: "auth.password.change",
    entityType: "User",
    entityId: userId,
    success: true,
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
}

export async function requestPasswordReset(rawIdentity: string, meta: RequestMeta) {
  const normalized = normalizeIdentity(rawIdentity);
  const user = normalized.email
    ? await db.user.findUnique({ where: { email: normalized.email } })
    : normalized.phone
      ? await db.user.findUnique({ where: { phone: normalized.phone } })
      : null;
  // Always return success (no account enumeration); token only when user exists.
  if (user) {
    const token = newOpaqueToken();
    await db.verificationToken.create({
      data: {
        userId: user.id,
        identifier: (user.email || user.phone || rawIdentity).toLowerCase(),
        kind: "password_reset",
        tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + config.verification.passwordResetMinutes * 60_000),
      },
    });
    await audit({
      actorUserId: user.id,
      action: "auth.password.reset_requested",
      entityType: "User",
      entityId: user.id,
      requestId: meta.requestId,
      ip: meta.ip,
    });
    if (!config.app.isProd) {
      return { token };
    }
    // Production: token leaves ONLY via the communication seam (S7-01).
    await deliverAuthToken(user, token, "password_reset", meta);
    return { token: undefined };
  }
  await dummyVerify();
  return { token: undefined };
}

export async function confirmPasswordReset(token: string, newPassword: string, meta: RequestMeta) {
  const row = await db.verificationToken.findUnique({ where: { tokenHash: tokenHash(token) } });
  if (!row || row.kind !== "password_reset" || row.consumedAt || row.expiresAt <= new Date() || !row.userId) {
    throw errors.business("Invalid or expired reset token", "پیوند بازیابی نامعتبر یا منقضی است.");
  }
  const policyError = passwordPolicyError(newPassword);
  if (policyError) throw errors.validation(policyError, [{ field: "password", rule: "policy" }]);
  await db.$transaction(async (tx) => {
    // upsert: credential-less accounts (e.g. sponsor representatives created by
    // the office) set their FIRST password through this same token flow.
    await tx.credential.upsert({
      where: { userId: row.userId! },
      create: { userId: row.userId!, passwordHash: await hashPassword(newPassword) },
      update: {
        passwordHash: await hashPassword(newPassword),
        failedAttempts: 0,
        lockedUntil: null,
        lastChangedAt: new Date(),
      },
    });
    await tx.verificationToken.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
  });
  await revokeAllSessionsForUser(row.userId, "all", "password_reset");
  await audit({
    actorUserId: row.userId,
    action: "auth.password.reset_completed",
    entityType: "User",
    entityId: row.userId,
    requestId: meta.requestId,
    ip: meta.ip,
  });
}

export async function verifyEmailWithToken(token: string, meta: RequestMeta) {
  const row = await db.verificationToken.findUnique({ where: { tokenHash: tokenHash(token) } });
  if (!row || row.kind !== "email_verify" || row.consumedAt || row.expiresAt <= new Date()) {
    throw errors.business("Invalid or expired verification token", "پیوند تأیید نامعتبر یا منقضی است.");
  }
  await db.verificationToken.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
  if (row.userId) {
    await audit({
      actorUserId: row.userId,
      action: "auth.email.verified",
      entityType: "User",
      entityId: row.userId,
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }
}

// ---------------------------------------------------------------------------
// MFA (TOTP)
// ---------------------------------------------------------------------------
export async function startMfaEnrollment(userId: string, meta: RequestMeta) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.email) throw errors.business("Email required for MFA", "برای فعال‌سازی دومرحله‌ای، ایمیل حساب لازم است.");
  if (user.mfaEnabled) throw errors.business("MFA already enabled", "ورود دومرحله‌ای از قبل فعال است.");
  const secret = generateTotpSecret();
  await db.user.update({ where: { id: userId }, data: { mfaSecret: secret, mfaConfirmedAt: null } });
  await audit({
    actorUserId: userId,
    action: "auth.mfa.enrollment_started",
    entityType: "User",
    entityId: userId,
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { secret, uri: otpauthUri(user.email, secret) };
}

export async function confirmMfaEnrollment(userId: string, code: string, meta: RequestMeta) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.mfaSecret) throw errors.business("Start enrollment first", "ابتدا فعال‌سازی را آغاز کنید.");
  if (!verifyTotp(user.mfaSecret, code)) throw errors.mfaInvalid();
  await db.user.update({
    where: { id: userId },
    data: { mfaEnabled: true, mfaConfirmedAt: new Date() },
  });
  await audit({
    actorUserId: userId,
    action: "auth.mfa.enabled",
    entityType: "User",
    entityId: userId,
    requestId: meta.requestId,
    ip: meta.ip,
  });
}

export async function disableMfa(userId: string, password: string, meta: RequestMeta) {
  const credential = await db.credential.findUnique({ where: { userId } });
  if (!credential || !(await verifyPassword(credential.passwordHash, password))) {
    throw errors.invalidCredentials();
  }
  await db.user.update({
    where: { id: userId },
    data: { mfaEnabled: false, mfaSecret: null, mfaConfirmedAt: null },
  });
  await audit({
    actorUserId: userId,
    action: "auth.mfa.disabled",
    entityType: "User",
    entityId: userId,
    requestId: meta.requestId,
    ip: meta.ip,
  });
}
