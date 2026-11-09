/**
 * User administration service (Stage 1) — internal user lifecycle.
 * Create staff users, invitations, activation/deactivation/suspension,
 * role assignment/revocation with scope, effective-permission inspection,
 * login history and session visibility, department assignment.
 * Protects the last active SUPER_ADMIN from removal/privilege loss.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { hashPassword, passwordPolicyError } from "@/lib/auth/password";
import { tokenHash, newOpaqueToken } from "@/lib/auth/tokens";
import { config } from "@/lib/config";
import { revokeAllSessionsForUser } from "@/lib/auth/session";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

const SUPER_ADMIN = "SUPER_ADMIN";
const EMP_NO_RE = /^EMP-\d{4,6}$/;

async function activeSuperAdminCount(): Promise<number> {
  return db.userRole.count({
    where: {
      role: { code: SUPER_ADMIN, portal: "office", deletedAt: null },
      user: { status: "active", deletedAt: null, staffMembership: { status: "active", deletedAt: null } },
      OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
    },
  });
}

async function assertNotLastSuperAdmin(userId: string, action: string) {
  const isSuper = await db.userRole.findFirst({
    where: {
      userId,
      role: { code: SUPER_ADMIN },
      OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
    },
  });
  if (!isSuper) return;
  const count = await activeSuperAdminCount();
  if (count <= 1) {
    throw errors.business(
      `Refusing to ${action} the last active SUPER_ADMIN`,
      "حذف یا تعلیق آخرین مدیر ارشد سیستم مجاز نیست. ابتدا مدیر ارشد دیگری تعیین کنید.",
    );
  }
}

export interface CreateStaffUserInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  employeeNo: string;
  departmentId?: string;
  roleIds: string[];
  scopeType?: string;
}

export async function createStaffUser(input: CreateStaffUserInput, actorId: string, meta: RequestMeta) {
  if (!EMP_NO_RE.test(input.employeeNo)) {
    throw errors.validation("employeeNo must match EMP-####", [
      { field: "employeeNo", rule: "pattern", expected: "EMP-0000" },
    ]);
  }
  const policyError = passwordPolicyError(input.password);
  if (policyError) throw errors.validation(policyError, [{ field: "password", rule: "policy" }]);
  const email = input.email.trim().toLowerCase();
  if (await db.user.findUnique({ where: { email } })) {
    throw errors.conflict("Email already registered", "این ایمیل قبلاً ثبت شده است.");
  }
  if (await db.staffMembership.findUnique({ where: { employeeNo: input.employeeNo } })) {
    throw errors.conflict("Employee number already used", "این شماره کارمندی قبلاً ثبت شده است.");
  }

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
    data: { userId: user.id, passwordHash: await hashPassword(input.password), mustChangePassword: true },
  });
  await db.staffMembership.create({
    data: {
      userId: user.id,
      employeeNo: input.employeeNo,
      departmentId: input.departmentId,
      status: "active",
    },
  });
  for (const roleId of input.roleIds) {
    await db.userRole.create({
      data: { userId: user.id, roleId, scopeType: input.scopeType || "global", scopeId: "", assignedById: actorId },
    });
  }
  await db.notification.create({
    data: {
      userId: user.id,
      titleFa: "حساب سازمانی شما ساخته شد",
      bodyFa: "به پنل سازمانی خوش آمدید. برای امنیت، رمز عبور خود را تغییر دهید.",
      link: "/office/security",
    },
  });
  await audit({
    actorUserId: actorId,
    action: "user.created",
    entityType: "User",
    entityId: user.id,
    after: { email, employeeNo: input.employeeNo, roles: input.roleIds.length },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { userId: user.id };
}

// ---------------------------------------------------------------------------
// Status transitions: activate / deactivate / suspend
// ---------------------------------------------------------------------------
export type UserStatusAction = "activate" | "deactivate" | "suspend";

export async function setUserStatus(
  targetUserId: string,
  action: UserStatusAction,
  actorId: string,
  actorRoleCodes: string[],
  meta: RequestMeta,
) {
  if (action !== "activate") {
    // Deactivation/suspension must never strand the platform without an admin.
    await assertNotLastSuperAdmin(targetUserId, action);
  }
  const status = action === "activate" ? "active" : action === "suspend" ? "locked" : "disabled";
  const before = await db.user.findUnique({ where: { id: targetUserId } });
  if (!before || before.deletedAt) throw errors.notFound();
  await db.user.update({ where: { id: targetUserId }, data: { status } });
  if (status !== "active") {
    await revokeAllSessionsForUser(targetUserId, "all", `account_${status}`);
  }
  await audit({
    actorUserId: actorId,
    roleSnapshot: actorRoleCodes.join(","),
    action: `user.status.${action}`,
    entityType: "User",
    entityId: targetUserId,
    before: { status: before.status },
    after: { status },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { status };
}

// ---------------------------------------------------------------------------
// Role assignment / revocation
// ---------------------------------------------------------------------------
export async function assignRole(
  targetUserId: string,
  roleId: string,
  scopeType: string,
  scopeId: string,
  actorId: string,
  actorRoleCodes: string[],
  meta: RequestMeta,
) {
  if (!targetUserId || !roleId) {
    throw errors.validation("targetUserId and roleId are required", [
      { field: "roleId", rule: "required" },
    ]);
  }
  const role = await db.role.findUnique({ where: { id: roleId } });
  if (!role || role.deletedAt) throw errors.notFound("Role not found");
  const existing = await db.userRole.findUnique({
    where: { userId_roleId_scopeType_scopeId: { userId: targetUserId, roleId, scopeType, scopeId } },
  });
  if (existing && (!existing.validTo || existing.validTo > new Date())) {
    throw errors.conflict("Role already assigned", "این نقش قبلاً به کاربر اختصاص یافته است.");
  }
  if (existing) {
    // re-grant after revocation: reuse row
    await db.userRole.update({
      where: { id: existing.id },
      data: { validTo: null, assignedById: actorId, updatedAt: new Date() },
    });
  } else {
    await db.userRole.create({
      data: { userId: targetUserId, roleId, scopeType, scopeId, assignedById: actorId },
    });
  }
  await audit({
    actorUserId: actorId,
    roleSnapshot: actorRoleCodes.join(","),
    action: "user.role.assigned",
    entityType: "User",
    entityId: targetUserId,
    after: { role: role.code, scopeType, scopeId },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
}

export async function revokeRole(
  targetUserId: string,
  roleId: string,
  actorId: string,
  actorRoleCodes: string[],
  meta: RequestMeta,
) {
  if (!targetUserId || !roleId) {
    throw errors.validation("targetUserId and roleId are required", [
      { field: "roleId", rule: "required" },
    ]);
  }
  const role = await db.role.findUnique({ where: { id: roleId } });
  if (!role) throw errors.notFound("Role not found");
  if (role.code === SUPER_ADMIN) await assertNotLastSuperAdmin(targetUserId, "revoke SUPER_ADMIN role");
  const res = await db.userRole.updateMany({
    where: { userId: targetUserId, roleId, validTo: null },
    data: { validTo: new Date() },
  });
  if (res.count === 0) throw errors.notFound("Active assignment not found");
  if (role.portal === "office") {
    // Revoking an office role ends its power on the next request; critical
    // removals also revoke active office sessions immediately (RBAC §1.6).
    await revokeAllSessionsForUser(targetUserId, "office", `role_revoked_${role.code}`);
  }
  await audit({
    actorUserId: actorId,
    roleSnapshot: actorRoleCodes.join(","),
    action: "user.role.revoked",
    entityType: "User",
    entityId: targetUserId,
    after: { role: role.code },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listUsers(opts: { q?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q
      ? {
          OR: [
            { displayNameFa: { contains: opts.q } },
            { email: { contains: opts.q.toLowerCase() } },
            { phone: { contains: opts.q } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      include: {
        staffMembership: { include: { department: true } },
        userRoles: {
          where: { OR: [{ validTo: null }, { validTo: { gt: new Date() } }] },
          include: { role: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    total,
    rows: rows.map((u) => ({
      id: u.id,
      displayNameFa: u.displayNameFa,
      email: u.email,
      phone: u.phone,
      status: u.status,
      mfaEnabled: u.mfaEnabled,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      employeeNo: u.staffMembership?.employeeNo ?? null,
      departmentNameFa: u.staffMembership?.department?.nameFa ?? null,
      membershipStatus: u.staffMembership?.status ?? null,
      roles: u.userRoles.map((ur) => ({ id: ur.roleId, code: ur.role.code, nameFa: ur.role.nameFa, portal: ur.role.portal, scopeType: ur.scopeType })),
    })),
  };
}

export async function getUserDetail(targetUserId: string) {
  const user = await db.user.findUnique({
    where: { id: targetUserId },
    include: {
      person: true,
      staffMembership: { include: { department: true } },
      userRoles: {
        where: { OR: [{ validTo: null }, { validTo: { gt: new Date() } }] },
        include: { role: { include: { permissions: { include: { permission: true } } } } },
      },
    },
  });
  if (!user || user.deletedAt) throw errors.notFound();
  const permissionCodes = new Set<string>();
  for (const ur of user.userRoles) {
    for (const rp of ur.role.permissions) permissionCodes.add(rp.permission.code);
  }
  const [sessions, loginHistory] = await Promise.all([
    db.session.findMany({
      where: { userId: targetUserId, revokedAt: null },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    db.loginHistory.findMany({
      where: { userId: targetUserId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);
  return {
    id: user.id,
    displayNameFa: user.displayNameFa,
    email: user.email,
    phone: user.phone,
    status: user.status,
    mfaEnabled: user.mfaEnabled,
    lastLoginAt: user.lastLoginAt,
    person: user.person
      ? { firstName: user.person.firstName, lastName: user.person.lastName, nationalId: user.person.nationalId }
      : null,
    employeeNo: user.staffMembership?.employeeNo ?? null,
    departmentId: user.staffMembership?.departmentId ?? null,
    departmentNameFa: user.staffMembership?.department?.nameFa ?? null,
    membershipStatus: user.staffMembership?.status ?? null,
    roles: user.userRoles.map((ur) => ({
      id: ur.roleId,
      code: ur.role.code,
      nameFa: ur.role.nameFa,
      portal: ur.role.portal,
      scopeType: ur.scopeType,
      assignedById: ur.assignedById,
    })),
    effectivePermissions: [...permissionCodes].sort(),
    sessions: sessions.map((s) => ({
      id: s.id,
      portal: s.portal,
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      absoluteExpiresAt: s.absoluteExpiresAt,
    })),
    loginHistory: loginHistory.map((h) => ({
      id: h.id,
      portal: h.portal,
      success: h.success,
      reason: h.reason,
      ip: h.ip,
      userAgent: h.userAgent,
      createdAt: h.createdAt,
    })),
  };
}

// ---------------------------------------------------------------------------
// Internal employee invitations (secure single-use token)
// ---------------------------------------------------------------------------
export interface InviteInput {
  email: string;
  displayNameFa: string;
  phone?: string;
  departmentId?: string;
  roleIds: string[];
}

export async function inviteStaffUser(input: InviteInput, actorId: string, actorRoleCodes: string[], meta: RequestMeta) {
  if (input.roleIds.length === 0) {
    throw errors.validation("At least one role required", [{ field: "roleIds", rule: "min", expected: 1 }]);
  }
  const email = input.email.trim().toLowerCase();
  if (await db.user.findUnique({ where: { email } })) {
    throw errors.conflict("Email already registered", "کاربری با این ایمیل وجود دارد.");
  }
  const token = newOpaqueToken();
  const invitation = await db.staffInvitation.create({
    data: {
      email,
      phone: input.phone,
      displayNameFa: input.displayNameFa.trim(),
      departmentId: input.departmentId,
      tokenHash: tokenHash(token),
      expiresAt: new Date(Date.now() + config.verification.invitationDays * 86_400_000),
      invitedById: actorId,
      roles: { create: input.roleIds.map((roleId) => ({ roleId })) },
    },
  });
  await audit({
    actorUserId: actorId,
    roleSnapshot: actorRoleCodes.join(","),
    action: "user.invited",
    entityType: "StaffInvitation",
    entityId: invitation.id,
    after: { email, roles: input.roleIds.length },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  // The invite link is shown once to the inviting admin, who hands it to the
  // employee over a trusted channel (no email transport yet — OD-04).
  const url = `/office/invite/accept?token=${token}`;
  return { invitationId: invitation.id, inviteUrl: url, expiresAt: invitation.expiresAt };
}

export async function listInvitations() {
  const rows = await db.staffInvitation.findMany({
    include: { roles: { include: { role: true } }, department: true, invitedBy: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map((i) => ({
    id: i.id,
    email: i.email,
    displayNameFa: i.displayNameFa,
    departmentNameFa: i.department?.nameFa ?? null,
    status: i.status,
    expiresAt: i.expiresAt,
    createdAt: i.createdAt,
    invitedBy: i.invitedBy.displayNameFa,
    roles: i.roles.map((r) => ({ code: r.role.code, nameFa: r.role.nameFa })),
  }));
}

export async function revokeInvitation(invitationId: string, actorId: string, actorRoleCodes: string[], meta: RequestMeta) {
  const inv = await db.staffInvitation.findUnique({ where: { id: invitationId } });
  if (!inv) throw errors.notFound();
  if (inv.status !== "pending") throw errors.business("Invitation not pending", "این دعوت‌نامه قابل لغو نیست.");
  await db.staffInvitation.update({ where: { id: invitationId }, data: { status: "revoked" } });
  await audit({
    actorUserId: actorId,
    roleSnapshot: actorRoleCodes.join(","),
    action: "user.invitation.revoked",
    entityType: "StaffInvitation",
    entityId: invitationId,
    before: { status: "pending" },
    after: { status: "revoked" },
    requestId: meta.requestId,
    ip: meta.ip,
  });
}

export async function acceptInvitation(token: string, password: string, meta: RequestMeta) {
  const inv = await db.staffInvitation.findUnique({
    where: { tokenHash: tokenHash(token) },
    include: { roles: true },
  });
  if (!inv || inv.status !== "pending" || inv.expiresAt <= new Date()) {
    throw errors.business("Invalid or expired invitation", "دعوت‌نامه نامعتبر یا منقضی است.");
  }
  const policyError = passwordPolicyError(password);
  if (policyError) throw errors.validation(policyError, [{ field: "password", rule: "policy" }]);
  if (await db.user.findUnique({ where: { email: inv.email } })) {
    throw errors.conflict("Email already registered", "کاربری با این ایمیل وجود دارد.");
  }
  const [firstName, ...rest] = inv.displayNameFa.split(" ");
  const person = await db.person.create({
    data: {
      firstName: firstName || "کاربر",
      lastName: rest.join(" "),
      email: inv.email,
      phone: inv.phone,
      dedupKey: `person:${crypto.randomUUID()}`,
    },
  });
  const user = await db.user.create({
    data: {
      personId: person.id,
      email: inv.email,
      phone: inv.phone,
      displayNameFa: inv.displayNameFa,
      status: "active",
    },
  });
  await db.$transaction([
    db.credential.create({ data: { userId: user.id, passwordHash: await hashPassword(password) } }),
    db.staffMembership.create({
      data: {
        userId: user.id,
        employeeNo: await nextEmployeeNo(),
        departmentId: inv.departmentId,
        status: "active",
      },
    }),
    ...inv.roles.map((r) =>
      db.userRole.create({ data: { userId: user.id, roleId: r.roleId, scopeType: "global", scopeId: "" } }),
    ),
    db.staffInvitation.update({
      where: { id: inv.id },
      data: { status: "accepted", acceptedAt: new Date(), acceptedByUserId: user.id },
    }),
  ]);
  await audit({
    actorUserId: user.id,
    action: "user.invitation.accepted",
    entityType: "StaffInvitation",
    entityId: inv.id,
    after: { userId: user.id },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { userId: user.id };
}

async function nextEmployeeNo(): Promise<string> {
  const last = await db.staffMembership.findFirst({
    orderBy: { employeeNo: "desc" },
    select: { employeeNo: true },
  });
  const n = last ? Number.parseInt(last.employeeNo.replace("EMP-", ""), 10) + 1 : 2;
  return `EMP-${String(n).padStart(4, "0")}`;
}

export async function updateMembershipDepartment(
  targetUserId: string,
  departmentId: string | null,
  actorId: string,
  actorRoleCodes: string[],
  meta: RequestMeta,
) {
  const membership = await db.staffMembership.findUnique({ where: { userId: targetUserId } });
  if (!membership) throw errors.notFound("Staff membership not found");
  const before = membership.departmentId;
  await db.staffMembership.update({ where: { id: membership.id }, data: { departmentId } });
  await audit({
    actorUserId: actorId,
    roleSnapshot: actorRoleCodes.join(","),
    action: "user.department.assigned",
    entityType: "User",
    entityId: targetUserId,
    before: { departmentId: before },
    after: { departmentId },
    requestId: meta.requestId,
    ip: meta.ip,
  });
}

export { activeSuperAdminCount };
