/**
 * People registry service (Stage 2 §1–2) — unified registry; a person may hold
 * any number of relationship types. Merging is transactional and fully
 * audited (PersonMergeLog + AuditLog). P3 fields masked per caller permission.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { maskPersonNationalId } from "@/lib/sensitive";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { findDuplicates, type DuplicateMatch } from "@/modules/people/duplicates";
import { randomUUID } from "node:crypto";

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listPeople(opts: {
  q?: string; relation?: string; status?: string; page: number; pageSize: number;
}) {
  const where = {
    deletedAt: null,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.relation ? { relations: { some: { kind: opts.relation } } } : {}),
    ...(opts.q
      ? {
          OR: [
            { firstName: { contains: opts.q } },
            { lastName: { contains: opts.q } },
            { phone: { contains: opts.q } },
            { email: { contains: opts.q.toLowerCase() } },
            { nationalId: { contains: opts.q } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.person.count({ where }),
    db.person.findMany({
      where,
      include: { relations: true, beneficiary: { select: { id: true, beneficiaryCode: true, status: true } }, tags: true },
      orderBy: { updatedAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    total,
    rows: rows.map((p) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      phone: p.phone,
      email: p.email,
      nationalId: p.nationalId, // list view: office callers with person.view; masked at API layer by permission
      status: p.status,
      verificationStatus: p.verificationStatus,
      preferredChannel: p.preferredChannel,
      createdAt: p.createdAt,
      relations: p.relations.map((r) => r.kind),
      tags: p.tags.map((t) => t.tag),
      beneficiaryCode: p.beneficiary?.beneficiaryCode ?? null,
      beneficiaryStatus: p.beneficiary?.status ?? null,
    })),
  };
}

export async function getPerson(personId: string, canSeeNationalId: boolean) {
  const p = await db.person.findUnique({
    where: { id: personId },
    include: {
      relations: true,
      tags: true,
      consents: true,
      interactions: { orderBy: { occurredAt: "desc" }, take: 50 },
      outgoingRels: { include: { toPerson: { select: { id: true, firstName: true, lastName: true } } } },
      incomingRels: { include: { fromPerson: { select: { id: true, firstName: true, lastName: true } } } },
      householdMembers: { where: { endedAt: null }, include: { household: true } },
      beneficiary: { select: { id: true, beneficiaryCode: true, status: true } },
      users: { select: { id: true, displayNameFa: true, email: true, status: true } },
      updateRequests: { orderBy: { createdAt: "desc" }, take: 10 },
      documents: { where: { deletedAt: null, archivedAt: null }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!p || p.deletedAt) throw errors.notFound();
  return {
    ...maskPersonNationalId(
      {
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        nationalId: p.nationalId,
        phone: p.phone,
        email: p.email,
        address: p.address,
        birthDate: p.birthDate,
        preferredChannel: p.preferredChannel,
        verificationStatus: p.verificationStatus,
        status: p.status,
        registrationSource: p.registrationSource,
        createdAt: p.createdAt,
      },
      canSeeNationalId,
    ),
    relations: p.relations.map((r) => ({ id: r.id, kind: r.kind, note: r.note })),
    tags: p.tags.map((t) => ({ id: t.id, tag: t.tag })),
    consents: p.consents.map((c) => ({
      id: c.id, kind: c.kind, granted: c.granted, grantedAt: c.grantedAt, revokedAt: c.revokedAt, note: c.note,
    })),
    interactions: p.interactions.map((i) => ({
      id: i.id, kind: i.kind, summary: i.summary, isInternal: i.isInternal,
      occurredAt: i.occurredAt, caseId: i.caseId,
    })),
    relationships: [
      ...p.outgoingRels.filter((r) => !r.endedAt).map((r) => ({
        id: r.id, direction: "out" as const, kind: r.kind,
        other: { id: r.toPerson.id, name: `${r.toPerson.firstName} ${r.toPerson.lastName}` }, startedAt: r.startedAt,
      })),
      ...p.incomingRels.filter((r) => !r.endedAt).map((r) => ({
        id: r.id, direction: "in" as const, kind: r.kind,
        other: { id: r.fromPerson.id, name: `${r.fromPerson.firstName} ${r.fromPerson.lastName}` }, startedAt: r.startedAt,
      })),
    ],
    household: p.householdMembers[0]
      ? { id: p.householdMembers[0].household.id, nameFa: p.householdMembers[0].household.nameFa, relation: p.householdMembers[0].relation }
      : null,
    beneficiary: p.beneficiary,
    accounts: p.users,
    updateRequests: p.updateRequests.map((u) => ({
      id: u.id, status: u.status, payload: JSON.parse(u.payloadJson || "{}"), createdAt: u.createdAt, note: u.note,
    })),
    documents: p.documents.map((d) => ({ id: d.id, kind: d.kind, mimeType: d.mimeType, sizeBytes: d.sizeBytes, createdAt: d.createdAt })),
  };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
export interface PersonInput {
  firstName: string;
  lastName: string;
  nationalId?: string;
  phone?: string;
  email?: string;
  address?: string;
  birthDate?: string;
  preferredChannel?: string;
  registrationSource?: string;
  relations?: string[];
  tags?: string[];
}

/** Create a person; runs duplicate detection and returns candidates instead of
 *  creating when `force` is not set and matches found (soft dupe guard). */
export async function createPerson(
  input: PersonInput,
  actorId: string,
  meta: RequestMeta,
  opts: { force?: boolean } = {},
): Promise<{ personId: string; duplicates?: DuplicateMatch[] }> {
  // Soft duplicate scan FIRST: matching candidates are more helpful than a bare
  // uniqueness conflict (the client can open/merge them or force-create).
  if (!opts.force) {
    const dupes = await findDuplicates({
      firstName: input.firstName,
      lastName: input.lastName,
      nationalId: input.nationalId,
      phone: input.phone,
      email: input.email,
    });
    if (dupes.length > 0) return { personId: "", duplicates: dupes };
  }
  if (input.nationalId && (await db.person.findUnique({ where: { nationalId: input.nationalId } }))) {
    throw errors.conflict("National ID already registered", "این کد ملی قبلاً ثبت شده است.");
  }
  if (input.phone && (await db.person.findUnique({ where: { phone: input.phone } }))) {
    throw errors.conflict("Phone already registered", "این شماره موبایل قبلاً ثبت شده است.");
  }
  const person = await db.person.create({
    data: {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      nationalId: input.nationalId,
      phone: input.phone,
      email: input.email,
      address: input.address,
      birthDate: input.birthDate ? new Date(input.birthDate) : null,
      preferredChannel: input.preferredChannel,
      registrationSource: input.registrationSource,
      dedupKey: `person:${randomUUID()}`,
      relations: input.relations?.length
        ? { create: input.relations.map((kind) => ({ kind })) }
        : undefined,
      tags: input.tags?.length ? { create: input.tags.map((tag) => ({ tag, createdById: actorId })) } : undefined,
    },
  });
  await audit({
    actorUserId: actorId,
    action: "person.created",
    entityType: "Person",
    entityId: person.id,
    after: { name: `${person.firstName} ${person.lastName}`, relations: input.relations ?? [] },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { personId: person.id };
}

export async function updatePerson(
  personId: string,
  input: Partial<PersonInput> & { verificationStatus?: string; status?: string },
  actorId: string,
  meta: RequestMeta,
) {
  const before = await db.person.findUnique({ where: { id: personId } });
  if (!before || before.deletedAt) throw errors.notFound();
  if (input.nationalId && input.nationalId !== before.nationalId) {
    if (await db.person.findUnique({ where: { nationalId: input.nationalId } })) {
      throw errors.conflict("National ID already registered", "این کد ملی متعلق به پرونده دیگری است.");
    }
  }
  if (input.phone && input.phone !== before.phone) {
    if (await db.person.findUnique({ where: { phone: input.phone } })) {
      throw errors.conflict("Phone already registered", "این شماره موبایل متعلق به پرونده دیگری است.");
    }
  }
  const after = await db.person.update({
    where: { id: personId },
    data: {
      ...(input.firstName !== undefined ? { firstName: input.firstName.trim() } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName.trim() } : {}),
      ...(input.nationalId !== undefined ? { nationalId: input.nationalId || null } : {}),
      ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
      ...(input.email !== undefined ? { email: input.email || null } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.birthDate !== undefined ? { birthDate: input.birthDate ? new Date(input.birthDate) : null } : {}),
      ...(input.preferredChannel !== undefined ? { preferredChannel: input.preferredChannel || null } : {}),
      ...(input.registrationSource !== undefined ? { registrationSource: input.registrationSource || null } : {}),
      ...(input.verificationStatus !== undefined ? { verificationStatus: input.verificationStatus } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });
  await audit({
    actorUserId: actorId,
    action: "person.updated",
    entityType: "Person",
    entityId: personId,
    before: { name: `${before.firstName} ${before.lastName}`, phone: before.phone, status: before.status },
    after: { name: `${after.firstName} ${after.lastName}`, phone: after.phone, status: after.status },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { personId };
}

export async function addTag(personId: string, tag: string, actorId: string, meta: RequestMeta) {
  const t = await db.personTag.upsert({
    where: { personId_tag: { personId, tag: tag.trim() } },
    create: { personId, tag: tag.trim(), createdById: actorId },
    update: {},
  });
  await audit({ actorUserId: actorId, action: "person.tag.added", entityType: "Person", entityId: personId, after: { tag: t.tag }, requestId: meta.requestId, ip: meta.ip });
  return t;
}

export async function removeTag(personId: string, tagId: string, actorId: string, meta: RequestMeta) {
  await db.personTag.deleteMany({ where: { id: tagId, personId } });
  await audit({ actorUserId: actorId, action: "person.tag.removed", entityType: "Person", entityId: personId, before: { tagId }, requestId: meta.requestId, ip: meta.ip });
}

export async function addRelation(personId: string, kind: string, note: string | undefined, actorId: string, meta: RequestMeta) {
  const exists = await db.personRelation.findUnique({ where: { personId_kind: { personId, kind } } });
  if (exists) throw errors.conflict("Relation kind already assigned", "این نوع نسبت قبلاً ثبت شده است.");
  const r = await db.personRelation.create({ data: { personId, kind, note } });
  await audit({ actorUserId: actorId, action: "person.relation.added", entityType: "Person", entityId: personId, after: { kind }, requestId: meta.requestId, ip: meta.ip });
  return r;
}

export async function removeRelation(personId: string, relationId: string, actorId: string, meta: RequestMeta) {
  await db.personRelation.deleteMany({ where: { id: relationId, personId } });
  await audit({ actorUserId: actorId, action: "person.relation.removed", entityType: "Person", entityId: personId, before: { relationId }, requestId: meta.requestId, ip: meta.ip });
}

export async function recordConsent(
  personId: string,
  kind: string,
  granted: boolean,
  note: string | undefined,
  actorId: string,
  meta: RequestMeta,
) {
  // A new consent row supersedes previous ones of the same kind.
  await db.consentRecord.updateMany({ where: { personId, kind, revokedAt: null }, data: { revokedAt: new Date() } });
  const c = await db.consentRecord.create({ data: { personId, kind, granted, note, recordedById: actorId } });
  await audit({
    actorUserId: actorId, action: granted ? "person.consent.granted" : "person.consent.revoked",
    entityType: "Person", entityId: personId, after: { kind, granted }, requestId: meta.requestId, ip: meta.ip,
  });
  return c;
}

/** Directed person-to-person relationship (household ties etc). */
export async function addPersonRelationship(
  fromPersonId: string,
  toPersonId: string,
  kind: string,
  note: string | undefined,
  actorId: string,
  meta: RequestMeta,
) {
  if (fromPersonId === toPersonId) {
    throw errors.business("Cannot relate a person to themselves", "نسبت دادن شخص به خودش مجاز نیست.");
  }
  const to = await db.person.findUnique({ where: { id: toPersonId } });
  if (!to || to.deletedAt) throw errors.notFound("Target person not found");
  const dup = await db.personRelationship.findUnique({
    where: { fromPersonId_toPersonId_kind: { fromPersonId, toPersonId, kind } },
  });
  if (dup && !dup.endedAt) {
    throw errors.conflict("Relationship already exists", "این نسبت قبلاً ثبت شده است.");
  }
  if (dup) {
    await db.personRelationship.update({ where: { id: dup.id }, data: { endedAt: null, startedAt: new Date() } });
  } else {
    await db.personRelationship.create({ data: { fromPersonId, toPersonId, kind, note, createdById: actorId } });
  }
  await audit({
    actorUserId: actorId, action: "person.relationship.added", entityType: "Person", entityId: fromPersonId,
    after: { toPersonId, kind }, requestId: meta.requestId, ip: meta.ip,
  });
}

export async function endPersonRelationship(relationshipId: string, actorId: string, meta: RequestMeta) {
  const rel = await db.personRelationship.findUnique({ where: { id: relationshipId } });
  if (!rel || rel.endedAt) throw errors.notFound();
  await db.personRelationship.update({ where: { id: relationshipId }, data: { endedAt: new Date() } });
  await audit({
    actorUserId: actorId, action: "person.relationship.ended", entityType: "Person", entityId: rel.fromPersonId,
    before: { toPersonId: rel.toPersonId, kind: rel.kind }, requestId: meta.requestId, ip: meta.ip,
  });
}

export async function logInteraction(
  personId: string,
  kind: string,
  summary: string,
  opts: { caseId?: string; isInternal?: boolean; occurredAt?: string },
  actorId: string,
  meta: RequestMeta,
) {
  const row = await db.interactionLog.create({
    data: {
      personId,
      kind,
      summary,
      caseId: opts.caseId || null,
      isInternal: opts.isInternal ?? true,
      occurredAt: opts.occurredAt ? new Date(opts.occurredAt) : new Date(),
      actorId,
    },
  });
  await audit({
    actorUserId: actorId, action: "person.interaction.logged", entityType: "Person", entityId: personId,
    after: { kind, caseId: opts.caseId ?? null }, requestId: meta.requestId, ip: meta.ip,
  });
  return row;
}

// ---------------------------------------------------------------------------
// Duplicate check + merge (§1)
// ---------------------------------------------------------------------------
export async function checkDuplicates(personId?: string, draft?: PersonInput): Promise<DuplicateMatch[]> {
  if (personId) {
    const p = await db.person.findUnique({ where: { id: personId } });
    if (!p) throw errors.notFound();
    return findDuplicates({ id: personId, firstName: p.firstName, lastName: p.lastName, nationalId: p.nationalId, phone: p.phone, email: p.email });
  }
  if (draft) {
    return findDuplicates({ firstName: draft.firstName, lastName: draft.lastName, nationalId: draft.nationalId, phone: draft.phone, email: draft.email });
  }
  throw errors.validation("personId or draft required");
}

export interface MergeInput {
  survivorId: string;
  mergedId: string;
  reason: string;
}

/**
 * Merge two person records. The survivor keeps its identity; every business
 * reference of the losing record moves to the survivor (accounts, beneficiary,
 * relationships, tags, consents, interactions, households, update requests).
 * The losing record is soft-deleted and the whole action is recorded in
 * PersonMergeLog + AuditLog. Irreversible via API by design (audit trail only).
 */
export async function mergePeople(input: MergeInput, actorId: string, meta: RequestMeta) {
  if (input.survivorId === input.mergedId) {
    throw errors.business("Cannot merge a person into itself", "ادغام یک پرونده با خودش مجاز نیست.");
  }
  const [survivor, merged] = await Promise.all([
    db.person.findUnique({ where: { id: input.survivorId } }),
    db.person.findUnique({ where: { id: input.mergedId } }),
  ]);
  if (!survivor || survivor.deletedAt || !merged || merged.deletedAt) {
    throw errors.notFound("One of the records is missing or already merged");
  }

  const moved = await db.$transaction(async (tx) => {
    const counts: Record<string, number> = {};
    const move = async (name: string, op: Promise<unknown>) => {
      const r = (await op) as { count?: number };
      counts[name] = r?.count ?? 0;
    };

    // Fill blanks on survivor from merged record
    await tx.person.update({
      where: { id: survivor.id },
      data: {
        nationalId: survivor.nationalId ?? merged.nationalId,
        phone: survivor.phone ?? merged.phone,
        email: survivor.email ?? merged.email,
        address: survivor.address ?? merged.address,
        birthDate: survivor.birthDate ?? merged.birthDate,
        preferredChannel: survivor.preferredChannel ?? merged.preferredChannel,
        registrationSource: survivor.registrationSource ?? merged.registrationSource,
      },
    });

    await move("users", tx.user.updateMany({ where: { personId: merged.id }, data: { personId: survivor.id } }));
    await move("beneficiary", tx.beneficiary.updateMany({ where: { personId: merged.id }, data: { personId: survivor.id } }));
    await move("householdHeads", tx.household.updateMany({ where: { headPersonId: merged.id }, data: { headPersonId: survivor.id } }));
    // household memberships: skip if survivor already an active member of that household
    const mergedMemberships = await tx.householdMember.findMany({ where: { personId: merged.id, endedAt: null } });
    let movedMemberships = 0;
    for (const m of mergedMemberships) {
      const clash = await tx.householdMember.findFirst({
        where: { householdId: m.householdId, personId: survivor.id, endedAt: null },
      });
      if (clash) {
        await tx.householdMember.update({ where: { id: m.id }, data: { endedAt: new Date(), note: "merged" } });
      } else {
        await tx.householdMember.update({ where: { id: m.id }, data: { personId: survivor.id } });
        movedMemberships++;
      }
    }
    counts.householdMemberships = movedMemberships;
    await move("tags", tx.personTag.updateMany({ where: { personId: merged.id }, data: { personId: survivor.id } }));
    await move("consents", tx.consentRecord.updateMany({ where: { personId: merged.id }, data: { personId: survivor.id } }));
    await move("interactions", tx.interactionLog.updateMany({ where: { personId: merged.id }, data: { personId: survivor.id } }));
    await move("updateRequests", tx.personUpdateRequest.updateMany({ where: { personId: merged.id }, data: { personId: survivor.id } }));
    await move("relations", tx.personRelation.updateMany({ where: { personId: merged.id }, data: { personId: survivor.id } }));
    // person-to-person relationships: unique (from,to,kind) — drop ones that now clash
    const mergedRels = await tx.personRelationship.findMany({
      where: { OR: [{ fromPersonId: merged.id }, { toPersonId: merged.id }] },
    });
    let movedRels = 0;
    for (const r of mergedRels) {
      const fromId = r.fromPersonId === merged.id ? survivor.id : r.fromPersonId;
      const toId = r.toPersonId === merged.id ? survivor.id : r.toPersonId;
      if (fromId === toId) continue;
      const clash = await tx.personRelationship.findUnique({
        where: { fromPersonId_toPersonId_kind: { fromPersonId: fromId, toPersonId: toId, kind: r.kind } },
      });
      if (clash && clash.id !== r.id && !clash.endedAt) {
        await tx.personRelationship.update({ where: { id: r.id }, data: { endedAt: new Date() } });
      } else {
        await tx.personRelationship.update({
          where: { id: r.id },
          data: fromId === survivor.id ? { fromPersonId: survivor.id } : { toPersonId: survivor.id },
        });
        movedRels++;
      }
    }
    counts.relationships = movedRels;

    // Soft-delete the losing record
    await tx.person.update({ where: { id: merged.id }, data: { status: "archived", deletedAt: new Date() } });
    // Merge log (append-only)
    await tx.personMergeLog.create({
      data: {
        survivorId: survivor.id,
        mergedId: merged.id,
        reason: input.reason,
        movedCounts: JSON.stringify(counts),
        actorId,
      },
    });
    return counts;
  });

  await audit({
    actorUserId: actorId,
    action: "person.merged",
    entityType: "Person",
    entityId: survivor.id,
    before: { mergedId: merged.id, mergedName: `${merged.firstName} ${merged.lastName}` },
    after: { survivorId: survivor.id, moved },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { survivorId: survivor.id, mergedId: merged.id, moved };
}
