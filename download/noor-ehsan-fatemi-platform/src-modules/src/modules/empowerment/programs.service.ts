/**
 * Empowerment programs (owner STAGE 4 §1–2).
 *
 * Programs build beneficiaries' skills and economic independence. Categories
 * come from the `program_category` lookup; the lifecycle is a fixed map
 * (draft → active ⇄ paused → completed / cancelled → archived). Participants
 * are beneficiaries (همراهان نور) enrolled by authorized staff — enrollment,
 * attendance, skills, assessments, certificates, employment outcomes and
 * follow-ups are all tracked per ProgramEnrollment.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextProgramNo, nextEnrollmentNo, nextCertificateNo } from "@/modules/codes";
import { PROGRAM_CATEGORIES, PROGRAM_STATUSES, PROGRAM_WORKFLOW, ENROLLMENT_STATUSES } from "./validators";
import { dispatchNotification } from "@/modules/shop/notify.service";

// ---------------------------------------------------------------------------
// Programs
// ---------------------------------------------------------------------------
export interface ProgramInput {
  titleFa: string;
  descriptionFa: string;
  category: string;
  objectives?: string;
  targetAudience?: string;
  eligibilityCriteria?: string;
  startDate: Date;
  endDate: Date;
  capacity: number;
  budgetToman?: number;
  ownerUserId?: string;
  trainers?: Array<{ nameFa: string; fieldFa?: string; note?: string }>;
}

async function assertCategory(category: string): Promise<void> {
  if (!PROGRAM_CATEGORIES.includes(category as never)) {
    throw errors.validationFa("Unknown program category", "دستهٔ برنامه نامعتبر است.");
  }
  const lookup = await db.lookupValue.findUnique({ where: { family_code: { family: "program_category", code: category } } });
  if (lookup && !lookup.isActive) throw errors.validationFa("Category inactive", "این دسته غیرفعال است.");
}

export async function createProgram(input: ProgramInput, actor: { userId: string }, meta: RequestMeta) {
  await assertCategory(input.category);
  if (input.endDate <= input.startDate) {
    throw errors.validationFa("End date must be after start date", "تاریخ پایان باید بعد از تاریخ شروع باشد.");
  }
  if (!Number.isInteger(input.capacity) || input.capacity < 1) {
    throw errors.validationFa("Capacity must be a positive integer", "ظرفیت باید عددی مثبت باشد.");
  }
  const program = await db.empowermentProgram.create({
    data: {
      programNo: await nextProgramNo(),
      titleFa: input.titleFa,
      descriptionFa: input.descriptionFa,
      category: input.category,
      objectives: input.objectives,
      targetAudience: input.targetAudience,
      eligibilityCriteria: input.eligibilityCriteria,
      startDate: input.startDate,
      endDate: input.endDate,
      capacity: input.capacity,
      budgetToman: input.budgetToman ?? 0,
      status: "draft",
      ownerUserId: input.ownerUserId ?? actor.userId,
      createdById: actor.userId,
      trainers: input.trainers?.length
        ? { create: input.trainers.map((t) => ({ nameFa: t.nameFa, fieldFa: t.fieldFa, note: t.note })) }
        : undefined,
    },
  });
  await audit({ actorUserId: actor.userId, action: "program.created", entityType: "EmpowermentProgram", entityId: program.id, after: { programNo: program.programNo, category: program.category }, requestId: meta.requestId, ip: meta.ip });
  return program;
}

export async function updateProgram(id: string, input: Partial<ProgramInput>, actor: { userId: string }, meta: RequestMeta) {
  const program = await db.empowermentProgram.findUnique({ where: { id }, include: { enrollments: true } });
  if (!program || program.deletedAt) throw errors.notFound("Program not found");
  if (input.category) await assertCategory(input.category);
  if (input.endDate && input.startDate && input.endDate <= input.startDate) {
    throw errors.validationFa("End date must be after start date", "تاریخ پایان باید بعد از تاریخ شروع باشد.");
  }
  if (input.capacity !== undefined && (!Number.isInteger(input.capacity) || input.capacity < program.enrollments.length)) {
    throw errors.validationFa("Capacity cannot be less than current enrollments", "ظرفیت نمی‌تواند کمتر از تعداد شرکت‌کنندگان فعلی باشد.");
  }
  const before = { titleFa: program.titleFa, capacity: program.capacity, budgetToman: program.budgetToman, status: program.status };
  const updated = await db.empowermentProgram.update({
    where: { id },
    data: {
      titleFa: input.titleFa ?? undefined,
      descriptionFa: input.descriptionFa ?? undefined,
      category: input.category ?? undefined,
      objectives: input.objectives ?? undefined,
      targetAudience: input.targetAudience ?? undefined,
      eligibilityCriteria: input.eligibilityCriteria ?? undefined,
      startDate: input.startDate ?? undefined,
      endDate: input.endDate ?? undefined,
      capacity: input.capacity ?? undefined,
      budgetToman: input.budgetToman ?? undefined,
      version: { increment: 1 },
    },
  });
  await audit({ actorUserId: actor.userId, action: "program.updated", entityType: "EmpowermentProgram", entityId: id, before, after: { titleFa: updated.titleFa, capacity: updated.capacity, budgetToman: updated.budgetToman, status: updated.status }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

/** Fixed lifecycle transitions; `archived` allowed from terminal states. */
export async function transitionProgram(id: string, to: string, note: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const program = await db.empowermentProgram.findUnique({ where: { id } });
  if (!program || program.deletedAt) throw errors.notFound("Program not found");
  if (!PROGRAM_STATUSES.includes(to as never)) throw errors.validation("Unknown target status");
  const allowed = (PROGRAM_WORKFLOW as Record<string, readonly string[]>)[program.status] ?? [];
  if (!allowed.includes(to)) {
    throw errors.business(`Transition ${program.status} → ${to} is not allowed`, `گذار وضعیت از «${program.status}» به «${to}» مجاز نیست.`);
  }
  if (to === "active") {
    const activeCount = await db.programEnrollment.count({ where: { programId: id, status: { in: ["enrolled", "active"] } } });
    if (activeCount > program.capacity) {
      throw errors.business("Enrollments exceed capacity", "تعداد شرکت‌کنندگان بیش از ظرفیت است.");
    }
  }
  const updated = await db.empowermentProgram.update({
    where: { id },
    data: {
      status: to,
      completedAt: to === "completed" ? new Date() : program.completedAt,
      cancelReason: to === "cancelled" ? (note ?? null) : program.cancelReason,
      version: { increment: 1 },
    },
  });
  await audit({ actorUserId: actor.userId, action: "program.status_changed", entityType: "EmpowermentProgram", entityId: id, before: { status: program.status }, after: { status: to, note }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function listPrograms(params: { q?: string; category?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(params.category ? { category: params.category } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.q ? { OR: [{ titleFa: { contains: params.q } }, { programNo: { contains: params.q } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.empowermentProgram.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        _count: { select: { enrollments: true } },
        trainers: { select: { id: true, nameFa: true, fieldFa: true } },
      },
    }),
    db.empowermentProgram.count({ where }),
  ]);
  return { rows, total };
}

export async function getProgram(id: string) {
  const program = await db.empowermentProgram.findUnique({
    where: { id },
    include: {
      trainers: true,
      enrollments: {
        include: {
          beneficiary: { select: { id: true, beneficiaryCode: true, person: { select: { firstName: true, lastName: true } } } },
          _count: { select: { attendance: true, assessments: true, skills: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      documents: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!program || program.deletedAt) throw errors.notFound("Program not found");
  const active = program.enrollments.filter((e) => ["enrolled", "active"].includes(e.status)).length;
  const completed = program.enrollments.filter((e) => e.status === "completed").length;
  const employed = program.enrollments.filter((e) => ["employed", "self_employed"].includes(e.employmentOutcome ?? "")).length;
  return { program, stats: { enrolled: active, completed, employed, capacityFillPct: program.capacity ? Math.round((active / program.capacity) * 100) : 0 } };
}

// ---------------------------------------------------------------------------
// Enrollment & participant tracking (§2)
// ---------------------------------------------------------------------------
export async function enrollBeneficiary(
  input: { programId: string; beneficiaryId: string; notes?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const program = await db.empowermentProgram.findUnique({ where: { id: input.programId } });
  if (!program || program.deletedAt) throw errors.notFound("Program not found");
  if (!["draft", "active", "paused"].includes(program.status)) {
    throw errors.business("Program is not open for enrollment", "این برنامه در حال حاضر پذیرش شرکت‌کننده ندارد.");
  }
  const beneficiary = await db.beneficiary.findUnique({ where: { id: input.beneficiaryId }, include: { person: { select: { firstName: true, lastName: true } } } });
  if (!beneficiary || beneficiary.deletedAt) throw errors.notFound("Beneficiary not found");
  if (!["active", "approved"].includes(beneficiary.status)) {
    throw errors.business("Beneficiary is not in an enrollable state", "این همراه نور واجد شرایط ثبت‌نام نیست.");
  }
  const dup = await db.programEnrollment.findUnique({ where: { programId_beneficiaryId: { programId: program.id, beneficiaryId: input.beneficiaryId } } });
  if (dup) throw errors.conflict("Already enrolled", "این همراه نور قبلاً در برنامه ثبت‌نام شده است.");
  const activeCount = await db.programEnrollment.count({ where: { programId: program.id, status: { in: ["enrolled", "active"] } } });
  if (activeCount >= program.capacity) {
    throw errors.business("Program capacity is full", "ظرفیت برنامه تکمیل است.");
  }

  const enrollment = await db.programEnrollment.create({
    data: {
      enrollmentNo: await nextEnrollmentNo(),
      programId: program.id,
      beneficiaryId: input.beneficiaryId,
      status: "enrolled",
      notes: input.notes,
      enrolledById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId, action: "program.enrolled", entityType: "ProgramEnrollment", entityId: enrollment.id,
    after: { enrollmentNo: enrollment.enrollmentNo, programNo: program.programNo, beneficiaryCode: beneficiary.beneficiaryCode },
    requestId: meta.requestId, ip: meta.ip,
  });
  const ownerNotified = await dispatchNotification({
    kind: "program_enrollment",
    userId: program.ownerUserId,
    titleFa: "ثبت‌نام جدید در برنامه توانمندسازی",
    bodyFa: `${beneficiary.person.firstName} ${beneficiary.person.lastName} در برنامه «${program.titleFa}» ثبت‌نام شد (${enrollment.enrollmentNo}).`,
    link: `/office/programs/${program.id}`,
    relatedType: "ProgramEnrollment",
    relatedId: enrollment.id,
  });
  void ownerNotified;
  return enrollment;
}

export async function updateEnrollment(
  id: string,
  input: { status?: string; progressPercent?: number; employmentOutcome?: string; employmentNotes?: string; productionCapability?: string; notes?: string; droppedReason?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const enrollment = await db.programEnrollment.findUnique({ where: { id }, include: { program: true, beneficiary: { include: { person: true } } } });
  if (!enrollment) throw errors.notFound("Enrollment not found");
  if (input.status && !ENROLLMENT_STATUSES.includes(input.status as never)) throw errors.validation("Unknown enrollment status");
  if (input.progressPercent !== undefined && (input.progressPercent < 0 || input.progressPercent > 100)) {
    throw errors.validationFa("Progress must be 0..100", "پیشرفت باید بین ۰ تا ۱۰۰ باشد.");
  }
  const before = { status: enrollment.status, progressPercent: enrollment.progressPercent, employmentOutcome: enrollment.employmentOutcome };
  const updated = await db.programEnrollment.update({
    where: { id },
    data: {
      status: input.status ?? undefined,
      progressPercent: input.progressPercent ?? undefined,
      employmentOutcome: input.employmentOutcome ?? undefined,
      employmentNotes: input.employmentNotes ?? undefined,
      productionCapability: input.productionCapability ?? undefined,
      notes: input.notes ?? undefined,
      droppedReason: input.droppedReason ?? undefined,
      completedAt: input.status === "completed" ? new Date() : undefined,
      version: { increment: 1 },
    },
  });
  await audit({ actorUserId: actor.userId, action: "program.enrollment_updated", entityType: "ProgramEnrollment", entityId: id, before, after: { status: updated.status, progressPercent: updated.progressPercent, employmentOutcome: updated.employmentOutcome }, requestId: meta.requestId, ip: meta.ip });
  void enrollment;
  return updated;
}

export async function recordAttendance(
  enrollmentId: string,
  input: { sessionOn: Date; status: string; note?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (!["present", "absent", "excused", "late"].includes(input.status)) throw errors.validation("Unknown attendance status");
  const enrollment = await db.programEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment) throw errors.notFound("Enrollment not found");
  const row = await db.enrollmentAttendance.upsert({
    where: { enrollmentId_sessionOn: { enrollmentId, sessionOn: input.sessionOn } },
    create: { enrollmentId, sessionOn: input.sessionOn, status: input.status, note: input.note, recordedById: actor.userId },
    update: { status: input.status, note: input.note, recordedById: actor.userId },
  });
  await audit({ actorUserId: actor.userId, action: "program.attendance_recorded", entityType: "ProgramEnrollment", entityId: enrollmentId, after: { sessionOn: input.sessionOn.toISOString(), status: input.status }, requestId: meta.requestId, ip: meta.ip });
  return row;
}

export async function addSkill(enrollmentId: string, input: { skill: string; level?: string }, actor: { userId: string }) {
  if (!["basic", "intermediate", "advanced"].includes(input.level ?? "basic")) throw errors.validation("Unknown skill level");
  const enrollment = await db.programEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment) throw errors.notFound("Enrollment not found");
  return db.participantSkill.create({
    data: { enrollmentId, skill: input.skill, level: input.level ?? "basic" },
  });
}

export async function addAssessment(
  enrollmentId: string,
  input: { kind: string; title: string; score?: number; maxScore?: number; result?: string; notes?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  if (!["entry", "midterm", "final", "practical"].includes(input.kind)) throw errors.validation("Unknown assessment kind");
  if (!["pending", "pass", "fail"].includes(input.result ?? "pending")) throw errors.validation("Unknown assessment result");
  const enrollment = await db.programEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment) throw errors.notFound("Enrollment not found");
  const row = await db.participantAssessment.create({
    data: {
      enrollmentId, kind: input.kind, title: input.title,
      score: input.score, maxScore: input.maxScore, result: input.result ?? "pending",
      notes: input.notes, assessedById: actor.userId,
    },
  });
  await audit({ actorUserId: actor.userId, action: "program.assessment_recorded", entityType: "ProgramEnrollment", entityId: enrollmentId, after: { kind: input.kind, title: input.title, result: input.result ?? "pending" }, requestId: meta.requestId, ip: meta.ip });
  return row;
}

/** Issue a completion certificate (one per enrollment; requires completed status). */
export async function issueCertificate(enrollmentId: string, actor: { userId: string }, meta: RequestMeta) {
  const enrollment = await db.programEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment) throw errors.notFound("Enrollment not found");
  if (enrollment.status !== "completed") {
    throw errors.business("Only completed participants receive certificates", "فقط شرکت‌کنندگان تکمیل‌کرده دوره گواهی می‌گیرند.");
  }
  if (enrollment.certificateNo) throw errors.conflict("Certificate already issued", "گواهی این شرکت‌کننده قبلاً صادر شده است.");
  const updated = await db.programEnrollment.update({
    where: { id: enrollmentId },
    data: { certificateNo: await nextCertificateNo(), certificateIssuedAt: new Date(), certificateIssuedById: actor.userId },
  });
  await audit({ actorUserId: actor.userId, action: "program.certificate_issued", entityType: "ProgramEnrollment", entityId: enrollmentId, after: { certificateNo: updated.certificateNo }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function addFollowUp(enrollmentId: string, input: { dueOn: Date; note: string }, actor: { userId: string }) {
  const enrollment = await db.programEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment) throw errors.notFound("Enrollment not found");
  return db.participantFollowUp.create({ data: { enrollmentId, dueOn: input.dueOn, note: input.note } });
}

export async function completeFollowUp(id: string, outcome: string, actor: { userId: string }) {
  const row = await db.participantFollowUp.findUnique({ where: { id } });
  if (!row) throw errors.notFound("Follow-up not found");
  return db.participantFollowUp.update({ where: { id }, data: { status: "done", outcome, doneAt: new Date(), doneById: actor.userId } });
}

export async function getEnrollment(id: string) {
  const enrollment = await db.programEnrollment.findUnique({
    where: { id },
    include: {
      program: { select: { id: true, programNo: true, titleFa: true, status: true } },
      beneficiary: { select: { id: true, beneficiaryCode: true, person: { select: { firstName: true, lastName: true } } } },
      attendance: { orderBy: { sessionOn: "desc" } },
      skills: true,
      assessments: { orderBy: { assessedAt: "desc" } },
      followUps: { orderBy: { dueOn: "asc" } },
    },
  });
  if (!enrollment) throw errors.notFound("Enrollment not found");
  return enrollment;
}

// ---------------------------------------------------------------------------
// Lazy sweep: programs past their end date auto-complete.
// ---------------------------------------------------------------------------
export async function sweepProgramStatuses(): Promise<number> {
  const stale = await db.empowermentProgram.findMany({
    where: { status: "active", endDate: { lt: new Date() }, deletedAt: null },
    select: { id: true },
    take: 100,
  });
  for (const p of stale) {
    await db.empowermentProgram.update({ where: { id: p.id }, data: { status: "completed", completedAt: new Date() } });
  }
  return stale.length;
}
