/**
 * Household service (Stage 2 §4) — a household may contain multiple
 * beneficiaries and related individuals; active membership is unique per
 * person; ended memberships are kept as history.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export async function listHouseholds(opts: { q?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(opts.q
      ? {
          OR: [
            { nameFa: { contains: opts.q } },
            { address: { contains: opts.q } },
            { members: { some: { person: { OR: [{ firstName: { contains: opts.q } }, { lastName: { contains: opts.q } }] } } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.household.count({ where }),
    db.household.findMany({
      where,
      include: {
        members: { where: { endedAt: null }, include: { person: { select: { id: true, firstName: true, lastName: true } } } },
        beneficiaries: { select: { id: true, beneficiaryCode: true, status: true } },
      },
      orderBy: { updatedAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    total,
    rows: rows.map((h) => ({
      id: h.id,
      nameFa: h.nameFa,
      address: h.address,
      memberCount: h.members.length,
      members: h.members.map((m) => ({
        id: m.id, personId: m.personId, name: `${m.person.firstName} ${m.person.lastName}`,
        relation: m.relation, isHead: m.isHead,
      })),
      beneficiaries: h.beneficiaries.map((b) => ({ beneficiaryCode: b.beneficiaryCode, status: b.status })),
    })),
  };
}

export async function getHousehold(householdId: string) {
  const h = await db.household.findUnique({
    where: { id: householdId },
    include: {
      members: { orderBy: { joinedAt: "desc" }, include: { person: { select: { id: true, firstName: true, lastName: true, phone: true } } } },
      beneficiaries: { include: { person: { select: { firstName: true, lastName: true } } } },
    },
  });
  if (!h || h.deletedAt) throw errors.notFound();
  return {
    id: h.id,
    nameFa: h.nameFa,
    address: h.address,
    notes: h.notes,
    members: h.members.map((m) => ({
      id: m.id, personId: m.personId, name: `${m.person.firstName} ${m.person.lastName}`,
      phone: m.person.phone, relation: m.relation, isHead: m.isHead,
      joinedAt: m.joinedAt, endedAt: m.endedAt, active: !m.endedAt,
    })),
    beneficiaries: h.beneficiaries.map((b) => ({
      id: b.id, beneficiaryCode: b.beneficiaryCode, status: b.status,
      name: `${b.person.firstName} ${b.person.lastName}`,
    })),
  };
}

export interface HouseholdInput {
  nameFa?: string;
  address?: string;
  notes?: string;
  headPersonId?: string;
}

export async function createHousehold(input: HouseholdInput, actorId: string, meta: RequestMeta) {
  const h = await db.household.create({
    data: {
      nameFa: input.nameFa,
      address: input.address,
      notes: input.notes,
      headPersonId: input.headPersonId,
      ...(input.headPersonId
        ? { members: { create: { personId: input.headPersonId, relation: "head", isHead: true } } }
        : {}),
    },
  });
  await audit({
    actorUserId: actorId, action: "household.created", entityType: "Household", entityId: h.id,
    after: { nameFa: input.nameFa ?? null }, requestId: meta.requestId, ip: meta.ip,
  });
  return { householdId: h.id };
}

export async function updateHousehold(householdId: string, input: HouseholdInput, actorId: string, meta: RequestMeta) {
  const before = await db.household.findUnique({ where: { id: householdId } });
  if (!before || before.deletedAt) throw errors.notFound();
  const h = await db.household.update({
    where: { id: householdId },
    data: {
      ...(input.nameFa !== undefined ? { nameFa: input.nameFa } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.headPersonId !== undefined ? { headPersonId: input.headPersonId || null } : {}),
    },
  });
  await audit({
    actorUserId: actorId, action: "household.updated", entityType: "Household", entityId: householdId,
    before: { nameFa: before.nameFa }, after: { nameFa: h.nameFa }, requestId: meta.requestId, ip: meta.ip,
  });
  return { householdId };
}

export async function addMember(
  householdId: string,
  personId: string,
  relation: string,
  isHead: boolean,
  actorId: string,
  meta: RequestMeta,
) {
  const h = await db.household.findUnique({ where: { id: householdId } });
  if (!h || h.deletedAt) throw errors.notFound("Household not found");
  const person = await db.person.findUnique({ where: { id: personId } });
  if (!person || person.deletedAt) throw errors.notFound("Person not found");
  // Duplicate-membership guard: one active membership per person per household,
  // and one active household per person overall (a person belongs to one home).
  const activeHere = await db.householdMember.findFirst({ where: { householdId, personId, endedAt: null } });
  if (activeHere) {
    throw errors.conflict("Person is already an active member of this household", "این شخص از قبل عضو فعال این خانوار است.");
  }
  const activeAnywhere = await db.householdMember.findFirst({
    where: { personId, endedAt: null, household: { deletedAt: null } },
    include: { household: { select: { id: true, nameFa: true } } },
  });
  if (activeAnywhere) {
    throw errors.conflict(
      `Person is already a member of household «${activeAnywhere.household.nameFa ?? activeAnywhere.household.id}»`,
      "این شخص عضو خانوار دیگری است. ابتدا عضویت فعلی را خاتمه دهید.",
    );
  }
  if (isHead && (await db.householdMember.findFirst({ where: { householdId, isHead: true, endedAt: null } }))) {
    throw errors.conflict("Household already has a head", "این خانوار سرپرست فعال دارد.");
  }
  const m = await db.householdMember.create({ data: { householdId, personId, relation, isHead } });
  if (isHead && !h.headPersonId) {
    await db.household.update({ where: { id: householdId }, data: { headPersonId: personId } });
  }
  await audit({
    actorUserId: actorId, action: "household.member.added", entityType: "Household", entityId: householdId,
    after: { personId, relation, isHead }, requestId: meta.requestId, ip: meta.ip,
  });
  return m;
}

/** End a membership (history kept; re-adding creates a new row). */
export async function endMembership(memberId: string, actorId: string, meta: RequestMeta) {
  const m = await db.householdMember.findUnique({ where: { id: memberId } });
  if (!m || m.endedAt) throw errors.notFound();
  await db.householdMember.update({ where: { id: memberId }, data: { endedAt: new Date() } });
  const h = await db.household.findUnique({ where: { id: m.householdId } });
  if (h?.headPersonId === m.personId) {
    await db.household.update({ where: { id: m.householdId }, data: { headPersonId: null } });
  }
  await audit({
    actorUserId: actorId, action: "household.member.ended", entityType: "Household", entityId: m.householdId,
    before: { personId: m.personId, relation: m.relation }, requestId: meta.requestId, ip: meta.ip,
  });
}

/** Change an active member's relation/kind (history via audit). */
export async function updateMemberRelation(memberId: string, relation: string, isHead: boolean, actorId: string, meta: RequestMeta) {
  const m = await db.householdMember.findUnique({ where: { id: memberId } });
  if (!m || m.endedAt) throw errors.notFound();
  if (isHead) {
    const otherHead = await db.householdMember.findFirst({
      where: { householdId: m.householdId, isHead: true, endedAt: null, id: { not: memberId } },
    });
    if (otherHead) throw errors.conflict("Household already has a head", "این خانوار سرپرست فعال دارد.");
  }
  await db.householdMember.update({ where: { id: memberId }, data: { relation, isHead } });
  await audit({
    actorUserId: actorId, action: "household.member.updated", entityType: "Household", entityId: m.householdId,
    before: { relation: m.relation, isHead: m.isHead }, after: { relation, isHead }, requestId: meta.requestId, ip: meta.ip,
  });
}
