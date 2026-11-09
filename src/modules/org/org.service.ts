/**
 * Organization management (STAGE 6 §1) — profile, departments (Stage 1 model),
 * teams, branches/locations, hierarchy, job positions, reporting relationships
 * and versioned organizational policies.
 *
 * D-030: single legal entity — NO multi-tenancy. `OrgLocation` models branches
 * so future locations need no structural change (departments/teams/events/
 * employees all carry an optional locationId).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { getSettingRaw } from "@/modules/settings/settings.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const POSITION_LEVELS = ["executive", "manager", "supervisor", "staff", "volunteer"] as const;
export const POLICY_STATUSES = ["draft", "active", "retired"] as const;

// --- Locations (branches / operational sites) --------------------------------

export async function listLocations() {
  return db.orgLocation.findMany({
    orderBy: [{ isPrimary: "desc" }, { nameFa: "asc" }],
    include: { _count: { select: { teams: true, employees: true, events: true } } },
  });
}

export async function upsertLocation(
  input: { id?: string; code: string; nameFa: string; city?: string; address?: string; phone?: string; timezone?: string; isPrimary?: boolean; isActive?: boolean; note?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const data = {
    code: input.code.trim().toUpperCase(),
    nameFa: input.nameFa.trim(),
    city: input.city?.trim() || null,
    address: input.address?.trim() || null,
    phone: input.phone?.trim() || null,
    timezone: input.timezone?.trim() || "Asia/Tehran",
    isPrimary: input.isPrimary === true,
    isActive: input.isActive !== false,
    note: input.note?.trim() || null,
  };
  if (data.isPrimary) {
    // only one primary location
    await db.orgLocation.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
  }
  const row = input.id
    ? await db.orgLocation.update({ where: { id: input.id }, data })
    : await db.orgLocation.create({ data });
  await audit({
    actorUserId: actor.userId, action: input.id ? "org.location.updated" : "org.location.created",
    entityType: "OrgLocation", entityId: row.id, after: { code: row.code, nameFa: row.nameFa },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Teams --------------------------------------------------------------------

export async function listTeams() {
  return db.team.findMany({
    orderBy: { nameFa: "asc" },
    include: { department: true, location: true },
  });
}

export async function upsertTeam(
  input: { id?: string; code: string; nameFa: string; departmentId?: string; locationId?: string; leadUserId?: string; isActive?: boolean },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (input.departmentId) {
    const dept = await db.department.findFirst({ where: { id: input.departmentId, deletedAt: null } });
    if (!dept) throw errors.validation("Unknown department");
  }
  const data = {
    code: input.code.trim().toUpperCase(),
    nameFa: input.nameFa.trim(),
    departmentId: input.departmentId || null,
    locationId: input.locationId || null,
    leadUserId: input.leadUserId || null,
    isActive: input.isActive !== false,
  };
  const row = input.id
    ? await db.team.update({ where: { id: input.id }, data })
    : await db.team.create({ data });
  await audit({
    actorUserId: actor.userId, action: input.id ? "org.team.updated" : "org.team.created",
    entityType: "Team", entityId: row.id, after: { code: row.code, nameFa: row.nameFa },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Job positions --------------------------------------------------------------

export async function listPositions() {
  return db.jobPosition.findMany({
    orderBy: [{ family: "asc" }, { titleFa: "asc" }],
    include: { _count: { select: { employees: true } } },
  });
}

export async function upsertPosition(
  input: { id?: string; code: string; titleFa: string; level?: string; family?: string; descriptionFa?: string; isActive?: boolean },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const level = (input.level ?? "staff") as (typeof POSITION_LEVELS)[number];
  if (!POSITION_LEVELS.includes(level)) throw errors.validation("Invalid position level");
  const data = {
    code: input.code.trim().toUpperCase(),
    titleFa: input.titleFa.trim(),
    level,
    family: input.family?.trim() || null,
    descriptionFa: input.descriptionFa?.trim() || null,
    isActive: input.isActive !== false,
  };
  const row = input.id
    ? await db.jobPosition.update({ where: { id: input.id }, data })
    : await db.jobPosition.create({ data });
  await audit({
    actorUserId: actor.userId, action: input.id ? "org.position.updated" : "org.position.created",
    entityType: "JobPosition", entityId: row.id, after: { code: row.code, titleFa: row.titleFa },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Organizational policies (versioned) ---------------------------------------

export async function listPolicies(includeAll = false) {
  return db.orgPolicy.findMany({
    where: includeAll ? {} : { status: { in: ["active", "draft"] } },
    orderBy: [{ code: "asc" }, { version: "desc" }],
  });
}

/** New version rows are appended; older versions are retired — history kept. */
export async function createPolicyVersion(
  input: { code: string; titleFa: string; bodyFa: string; category?: string; effectiveFrom?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const code = input.code.trim();
  if (!code) throw errors.validation("Policy code required");
  const latest = await db.orgPolicy.findFirst({ where: { code }, orderBy: { version: "desc" } });
  const version = (latest?.version ?? 0) + 1;
  const row = await db.orgPolicy.create({
    data: {
      code,
      titleFa: input.titleFa.trim(),
      bodyFa: input.bodyFa,
      category: input.category || "general",
      version,
      status: "active",
      effectiveFrom: input.effectiveFrom ? new Date(input.effectiveFrom) : new Date(),
      createdById: actor.userId,
    },
  });
  if (latest && latest.status === "active") {
    await db.orgPolicy.update({
      where: { id: latest.id },
      data: { status: "retired", effectiveTo: row.effectiveFrom ?? new Date() },
    });
  }
  await audit({
    actorUserId: actor.userId, action: "org.policy.version_created",
    entityType: "OrgPolicy", entityId: row.id,
    after: { code, version, retiredVersion: latest?.version ?? null },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function setPolicyStatus(
  id: string,
  status: (typeof POLICY_STATUSES)[number],
  actor: { userId: string },
  meta: RequestMeta,
) {
  const row = await db.orgPolicy.update({ where: { id }, data: { status } });
  await audit({
    actorUserId: actor.userId, action: "org.policy.status_changed",
    entityType: "OrgPolicy", entityId: id, after: { status },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Org profile & hierarchy ------------------------------------------------------

export interface OrgProfile {
  foundationInfo: Record<string, unknown>;
  currency: string;
  timezone: string;
  jalaliPrimary: boolean;
}

export async function orgProfile(): Promise<OrgProfile> {
  const [foundationInfo, currency, timezone, jalaliPrimary] = await Promise.all([
    getSettingRaw<Record<string, unknown>>("org.foundation_info", {}),
    getSettingRaw<string>("org.currency", "IRT"),
    getSettingRaw<string>("org.timezone", "Asia/Tehran"),
    getSettingRaw<boolean>("org.jalali_primary", true),
  ]);
  return { foundationInfo, currency, timezone, jalaliPrimary };
}

/** Department tree + team/position/employee counts — the org chart payload. */
export async function orgChart() {
  const [departments, teams, positions, locations] = await Promise.all([
    db.department.findMany({
      where: { deletedAt: null },
      include: {
        parent: { select: { id: true, nameFa: true } },
        _count: { select: { memberships: true, teams: true, employees: true, children: true } },
      },
      orderBy: { nameFa: "asc" },
    }),
    listTeams(),
    listPositions(),
    listLocations(),
  ]);
  const employees = await db.employee.findMany({
    where: { deletedAt: null, managerId: { not: null } },
    select: { id: true, managerId: true, userId: true, user: { select: { displayNameFa: true } }, position: { select: { titleFa: true } } },
  });
  return { departments, teams, positions, locations, reportingLines: employees };
}
