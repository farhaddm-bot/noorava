/**
 * Employee management (STAGE 6 §2) — HR master records over the office account.
 *
 * PRIVACY (D-030): HR information is kept SEPARATE from public profiles. The
 * registry `Person`/`User` remain the public-facing identity; `Employee` +
 * sub-models hold employment data. Salary (`baseSalaryToman`) and documents are
 * P3: masked unless `employee.salary.view` / `employee.document.view`, and
 * every sensitive read is audited (`employee.salary.viewed`).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextTrainingNo } from "@/modules/codes";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "volunteer"] as const;
export const EMPLOYEE_STATUSES = ["probation", "active", "on_leave", "suspended", "terminated", "resigned"] as const;
export const EMPLOYEE_CONTRACT_KINDS = ["permanent", "fixed_term", "project"] as const;
export const HISTORY_KINDS = [
  "hired", "promotion", "transfer", "department_change", "status_change", "salary_change", "contract", "termination",
] as const;

function isSensitiveEmployee(actor: { permissions: Set<string> }, permission: string): boolean {
  return actor.permissions.has(permission);
}

// --- List / detail ------------------------------------------------------------

export interface EmployeeListQuery {
  q?: string;
  departmentId?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export async function listEmployees(query: EmployeeListQuery) {
  const where = {
    deletedAt: null,
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const [rows, total] = await Promise.all([
    db.employee.findMany({
      where,
      include: {
        user: { select: { id: true, displayNameFa: true, email: true, status: true } },
        person: { select: { id: true, firstName: true, lastName: true, phone: true } },
        position: true,
        department: true,
        location: true,
        manager: { include: { user: { select: { displayNameFa: true } } } },
      },
      orderBy: { createdAt: "desc" },
      skip: ((query.page ?? 1) - 1) * (query.pageSize ?? 20),
      take: query.pageSize ?? 20,
    }),
    db.employee.count({ where }),
  ]);
  return { rows, total };
}

/**
 * Detail payload. Salary is stripped for actors without `employee.salary.view`
 * (and the access is audited when they DO hold it — P3 read logging).
 */
export async function getEmployee(
  id: string,
  actor: { userId: string; permissions: Set<string> },
  meta: RequestMeta,
) {
  const row = await db.employee.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true, displayNameFa: true, email: true, status: true,
          userRoles: { include: { role: { select: { code: true, nameFa: true } } } },
        },
      },
      person: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
      position: true,
      department: true,
      location: true,
      manager: { include: { user: { select: { displayNameFa: true } } } },
      reports: { include: { user: { select: { displayNameFa: true } } } },
      skills: true,
      documents: { select: { id: true, name: true, kind: true, mimeType: true, sizeBytes: true, createdAt: true } },
      history: { orderBy: { effectiveAt: "desc" } },
      trainings: { include: { training: { select: { code: true, titleFa: true, status: true, startsAt: true, endsAt: true } } } },
    },
  });
  if (!row || row.deletedAt) throw errors.notFound("Employee not found");

  const canSeeSalary = isSensitiveEmployee(actor, "employee.salary.view");
  let salary: number | null = null;
  if (row.baseSalaryToman != null) {
    if (canSeeSalary) {
      salary = row.baseSalaryToman;
      await audit({
        actorUserId: actor.userId, action: "employee.salary.viewed",
        entityType: "Employee", entityId: id, success: true,
        requestId: meta.requestId, ip: meta.ip,
      });
    } else {
      salary = null;
    }
  }
  return {
    ...row,
    baseSalaryToman: undefined, // stripped raw field
    salaryToman: salary,
    salaryMasked: !canSeeSalary && row.baseSalaryToman != null,
    userRoles: row.user.userRoles.map((ur) => ({ code: ur.role.code, nameFa: ur.role.nameFa })),
  };
}

// --- Create / update -----------------------------------------------------------

export interface EmployeeUpsertInput {
  userId: string;
  positionId?: string;
  departmentId?: string;
  locationId?: string;
  managerId?: string;
  employmentType?: (typeof EMPLOYMENT_TYPES)[number];
  status?: (typeof EMPLOYEE_STATUSES)[number];
  hiredAt?: string;
  contractKind?: (typeof EMPLOYEE_CONTRACT_KINDS)[number];
  contractStart?: string;
  contractEnd?: string;
  baseSalaryToman?: number;
  workPhone?: string;
  notes?: string;
}

/** An employee profile rides an ACTIVE office account with a staff membership. */
async function resolveStaffUser(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { staffMembership: true, person: true },
  });
  if (!user || user.deletedAt || user.status !== "active") throw errors.validation("کارمند باید کاربر فعال پنل سازمانی باشد.");
  if (!user.personId) throw errors.validation("حساب کاربر به شخص ثبت‌شده متصل نیست.");
  return user;
}

export async function createEmployee(input: EmployeeUpsertInput, actor: { userId: string }, meta: RequestMeta) {
  const user = await resolveStaffUser(input.userId);
  const existing = await db.employee.findUnique({ where: { userId: input.userId } });
  if (existing && !existing.deletedAt) throw errors.conflict("برای این کاربر قبلاً پروندهٔ پرسنلی ایجاد شده است.", "پروندهٔ پرسنلی تکراری است.");
  if (input.managerId === undefined || input.managerId === null) {
    // self-manager guard happens implicitly (no id); explicit self check below
  }
  if (input.managerId === input.userId) throw errors.validation("مدیر و کارمند نمی‌توانند یک نفر باشند.");
  const row = await db.employee.create({
    data: {
      userId: input.userId,
      personId: user.personId!,
      positionId: input.positionId || null,
      departmentId: input.departmentId || user.staffMembership?.departmentId || null,
      locationId: input.locationId || null,
      managerId: input.managerId || null,
      employmentType: input.employmentType ?? "full_time",
      status: input.status ?? "probation",
      hiredAt: input.hiredAt ? new Date(input.hiredAt) : null,
      contractKind: input.contractKind ?? null,
      contractStart: input.contractStart ? new Date(input.contractStart) : null,
      contractEnd: input.contractEnd ? new Date(input.contractEnd) : null,
      baseSalaryToman: input.baseSalaryToman ?? null,
      workPhone: input.workPhone?.trim() || null,
      notes: input.notes?.trim() || null,
    },
  });
  await db.employmentHistoryEntry.create({
    data: {
      employeeId: row.id, kind: "hired",
      toValue: input.positionId ? (await db.jobPosition.findUnique({ where: { id: input.positionId } }))?.titleFa ?? null : null,
      note: "ایجاد پروندهٔ پرسنلی", actorId: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "employee.created",
    entityType: "Employee", entityId: row.id, after: { userId: row.userId, status: row.status },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function updateEmployee(
  id: string,
  input: Partial<EmployeeUpsertInput> & { version?: number },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const before = await db.employee.findUnique({ where: { id }, include: { position: true, department: true } });
  if (!before || before.deletedAt) throw errors.notFound("Employee not found");
  if (input.version != null && input.version !== before.version) {
    throw errors.conflict("رکورد توسط دیگری ویرایش شده است. صفحه را تازه‌سازی کنید.", "Version conflict");
  }
  if (input.managerId === before.userId) throw errors.validation("مدیر و کارمند نمی‌توانند یک نفر باشند.");
  const data = {
    positionId: input.positionId !== undefined ? input.positionId || null : undefined,
    departmentId: input.departmentId !== undefined ? input.departmentId || null : undefined,
    locationId: input.locationId !== undefined ? input.locationId || null : undefined,
    managerId: input.managerId !== undefined ? input.managerId || null : undefined,
    employmentType: input.employmentType,
    status: input.status,
    hiredAt: input.hiredAt ? new Date(input.hiredAt) : undefined,
    contractKind: input.contractKind,
    contractStart: input.contractStart ? new Date(input.contractStart) : undefined,
    contractEnd: input.contractEnd ? new Date(input.contractEnd) : undefined,
    baseSalaryToman: input.baseSalaryToman,
    workPhone: input.workPhone?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    version: { increment: 1 },
  };

  const row = await db.$transaction(async (tx) => {
    const updated = await tx.employee.update({ where: { id }, data });
    // append-only history rows for meaningful changes
    const entries: Array<{ kind: (typeof HISTORY_KINDS)[number]; fromValue: string | null; toValue: string | null; note: string }> = [];
    if (input.positionId && input.positionId !== before.positionId) {
      entries.push({ kind: "promotion", fromValue: before.position?.titleFa ?? null, toValue: (await tx.jobPosition.findUnique({ where: { id: input.positionId } }))?.titleFa ?? null, note: "تغییر پست سازمانی" });
    }
    if (input.departmentId && input.departmentId !== before.departmentId) {
      entries.push({ kind: "department_change", fromValue: before.department?.nameFa ?? null, toValue: (await tx.department.findFirst({ where: { id: input.departmentId } }))?.nameFa ?? null, note: "جابجایی بین واحدها" });
    }
    if (input.status && input.status !== before.status) {
      entries.push({ kind: "status_change", fromValue: before.status, toValue: input.status, note: "تغییر وضعیت اشتغال" });
    }
    if (input.baseSalaryToman != null && input.baseSalaryToman !== before.baseSalaryToman) {
      entries.push({ kind: "salary_change", fromValue: before.baseSalaryToman != null ? "***" : null, toValue: "***", note: "تغییر حقوق (مقادیر محرمانه ثبت نمی‌شوند)" });
    }
    for (const e of entries) {
      await tx.employmentHistoryEntry.create({ data: { employeeId: id, ...e, actorId: actor.userId } });
    }
    return updated;
  });
  await audit({
    actorUserId: actor.userId, action: "employee.updated",
    entityType: "Employee", entityId: id,
    before: { status: before.status, positionId: before.positionId, departmentId: before.departmentId },
    after: { status: row.status, positionId: row.positionId, departmentId: row.departmentId },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Skills ---------------------------------------------------------------------

export async function setSkill(
  employeeId: string,
  input: { skill: string; level?: string; note?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const employee = await db.employee.findUnique({ where: { id: employeeId } });
  if (!employee || employee.deletedAt) throw errors.notFound("Employee not found");
  const row = await db.employeeSkill.upsert({
    where: { employeeId_skill: { employeeId, skill: input.skill.trim() } },
    create: { employeeId, skill: input.skill.trim(), level: input.level ?? "basic", note: input.note?.trim() || null },
    update: { level: input.level ?? "basic", note: input.note?.trim() || null },
  });
  await audit({
    actorUserId: actor.userId, action: "employee.skill.set",
    entityType: "EmployeeSkill", entityId: row.id, after: { skill: row.skill, level: row.level },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function removeSkill(employeeId: string, skillId: string, actor: { userId: string }, meta: RequestMeta) {
  const row = await db.employeeSkill.deleteMany({ where: { id: skillId, employeeId } });
  if (row.count === 0) throw errors.notFound("Skill not found");
  await audit({
    actorUserId: actor.userId, action: "employee.skill.removed",
    entityType: "EmployeeSkill", entityId: skillId, requestId: meta.requestId, ip: meta.ip,
  });
  return { removed: row.count };
}

// --- Trainings --------------------------------------------------------------------

export interface TrainingInput {
  titleFa: string;
  description?: string;
  providerFa?: string;
  startsAt?: string;
  endsAt?: string;
  capacity?: number;
}

export async function createTraining(input: TrainingInput, actor: { userId: string }, meta: RequestMeta) {
  const row = await db.training.create({
    data: {
      code: await nextTrainingNo(),
      titleFa: input.titleFa.trim(),
      description: input.description?.trim() || null,
      providerFa: input.providerFa?.trim() || null,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      capacity: input.capacity ?? null,
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "training.created",
    entityType: "Training", entityId: row.id, after: { code: row.code, titleFa: row.titleFa },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function listTrainings() {
  return db.training.findMany({
    orderBy: { createdAt: "desc" },
    include: { participants: { include: { employee: { include: { user: { select: { displayNameFa: true } } } } } } },
    take: 100,
  });
}

export async function enrollTraining(trainingId: string, employeeId: string, actor: { userId: string }, meta: RequestMeta) {
  const training = await db.training.findUnique({ where: { id: trainingId }, include: { participants: true } });
  if (!training) throw errors.notFound("Training not found");
  if (training.status === "cancelled") throw errors.business("آموزش لغو شده است.", "ثبت‌نام ممکن نیست.");
  if (training.participants.some((p) => p.employeeId === employeeId)) {
    throw errors.conflict("این کارمند قبلاً در این آموزش ثبت‌نام کرده است.", "ثبت‌نام تکراری.");
  }
  if (training.capacity != null && training.participants.length >= training.capacity) {
    throw errors.conflict("ظرفیت آموزش تکمیل است.", "ظرفیت تکمیل است.");
  }
  const row = await db.trainingParticipant.create({ data: { trainingId, employeeId } });
  await audit({
    actorUserId: actor.userId, action: "training.enrolled",
    entityType: "TrainingParticipant", entityId: row.id,
    after: { trainingId, employeeId }, requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

export async function setParticipantStatus(
  trainingId: string,
  participantId: string,
  status: "enrolled" | "attended" | "completed" | "absent",
  actor: { userId: string },
  meta: RequestMeta,
) {
  const row = await db.trainingParticipant.update({
    where: { id: participantId },
    data: { status, completedAt: status === "completed" ? new Date() : null },
  });
  await audit({
    actorUserId: actor.userId, action: "training.participant_status",
    entityType: "TrainingParticipant", entityId: participantId, after: { status },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Employment history (append-only) ----------------------------------------------

export async function addHistoryEntry(
  employeeId: string,
  input: { kind: (typeof HISTORY_KINDS)[number]; fromValue?: string; toValue?: string; note?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (!HISTORY_KINDS.includes(input.kind)) throw errors.validation("Invalid history kind");
  const employee = await db.employee.findUnique({ where: { id: employeeId } });
  if (!employee || employee.deletedAt) throw errors.notFound("Employee not found");
  const row = await db.employmentHistoryEntry.create({
    data: {
      employeeId,
      kind: input.kind,
      // salary values are NEVER written to history — the kind only
      fromValue: input.kind === "salary_change" ? null : input.fromValue?.trim() || null,
      toValue: input.kind === "salary_change" ? null : input.toValue?.trim() || null,
      note: input.note?.trim() || null,
      actorId: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "employee.history.appended",
    entityType: "EmploymentHistoryEntry", entityId: row.id, after: { kind: row.kind },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// --- Documents (private storage, per-read audit) ---------------------------------

export async function addEmployeeDocument(
  employeeId: string,
  stored: { storagePath: string; mimeType: string; sizeBytes: number; checksum: string },
  name: string,
  kind: string,
  actor: { userId: string },
  meta: RequestMeta,
) {
  const employee = await db.employee.findUnique({ where: { id: employeeId } });
  if (!employee || employee.deletedAt) throw errors.notFound("Employee not found");
  const row = await db.employeeDocument.create({
    data: { employeeId, kind, name: name.slice(0, 160), storagePath: stored.storagePath, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes, checksum: stored.checksum, uploadedById: actor.userId },
  });
  await audit({
    actorUserId: actor.userId, action: "employee.document.uploaded",
    entityType: "EmployeeDocument", entityId: row.id, after: { kind, employeeId },
    requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

/** Streaming read — `employee.document.view` (P3), every read audited. */
export async function readEmployeeDocument(docId: string, actor: { userId: string }, meta: RequestMeta) {
  const doc = await db.employeeDocument.findUnique({ where: { id: docId }, include: { employee: true } });
  if (!doc) throw errors.notFound("Document not found");
  await audit({
    actorUserId: actor.userId, action: "employee.document.viewed",
    entityType: "EmployeeDocument", entityId: doc.id, after: { employeeId: doc.employeeId },
    requestId: meta.requestId, ip: meta.ip,
  });
  const { readPrivateDocument } = await import("@/modules/documents/storage");
  return { doc, buffer: await readPrivateDocument(doc.storagePath) };
}
