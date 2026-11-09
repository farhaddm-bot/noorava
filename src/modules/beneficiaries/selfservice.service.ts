/**
 * Beneficiary self-service portal (Stage 2 §10) — public session, own scope
 * only. Beneficiaries can view their own masked case status, submit documents
 * and profile update requests; they can never approve cases or alter
 * assessments (no office permission is reachable from a public session).
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { maskBeneficiary } from "@/lib/sensitive";
import { caseStatusFa } from "@/modules/cases/cases.service";
import { savePrivateDocument } from "@/modules/documents/storage";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

async function ownBeneficiary(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { personId: true } });
  if (!user?.personId) throw errors.notFound("No linked person record");
  const b = await db.beneficiary.findUnique({
    where: { personId: user.personId },
    include: { person: true },
  });
  if (!b || b.deletedAt) throw errors.notFound("No beneficiary record");
  return b;
}

/** Own profile + beneficiary status (P3 of self is shown to self). */
export async function myBeneficiaryProfile(userId: string) {
  const b = await ownBeneficiary(userId);
  const raw = {
    beneficiaryCode: b.beneficiaryCode,
    status: b.status,
    intakeAt: b.intakeAt,
    employmentStatus: b.employmentStatus,
    monthlyIncomeToman: b.monthlyIncomeToman,
    monthlyExpenseToman: b.monthlyExpenseToman,
    housingStatus: b.housingStatus,
    educationLevel: b.educationLevel,
    healthStatus: b.healthStatus,
    skills: b.skills,
    person: {
      firstName: b.person.firstName,
      lastName: b.person.lastName,
      phone: b.person.phone,
      email: b.person.email,
      address: b.person.address,
      preferredChannel: b.person.preferredChannel,
    },
  };
  // Self sees own P3 data — mask helper used with canSeeSensitive=true.
  return maskBeneficiary(raw, true);
}

/** Own cases with masked internal detail (status, timeline, assistance). */
export async function myCases(userId: string) {
  const b = await ownBeneficiary(userId);
  const cases = await db.supportCase.findMany({
    where: { beneficiaryId: b.id },
    include: {
      statusHistory: { orderBy: { at: "desc" }, take: 10 },
      assistance: { where: { status: { in: ["approved", "disbursed"] } }, orderBy: { createdAt: "desc" } },
    },
    orderBy: { openedAt: "desc" },
  });
  return cases.map((c) => ({
    id: c.id,
    caseNo: c.caseNo,
    title: c.title,
    categoryCode: c.categoryCode,
    status: c.status,
    statusFa: caseStatusFa(c.status),
    priority: c.priority,
    openedAt: c.openedAt,
    closedAt: c.closedAt,
    // Internal amounts beyond entitlements stay masked from self-service:
    approvedAmountToman: c.approvedAmountToman,
    paidAmountToman: c.paidAmountToman,
    timeline: c.statusHistory.map((h) => ({ to: h.toStatus, statusFa: caseStatusFa(h.toStatus), at: h.at, reason: h.reason })),
    assistance: c.assistance.map((a) => ({
      id: a.id, kind: a.kind, status: a.status, amountToman: a.amountToman, disbursedAt: a.disbursedAt,
    })),
  }));
}

/** Submit a document from the portal (goes to the beneficiary's record). */
export async function submitMyDocument(
  userId: string,
  file: File,
  kind: string,
  meta: RequestMeta,
) {
  const b = await ownBeneficiary(userId);
  const stored = await savePrivateDocument(file, "beneficiaries");
  const row = await db.beneficiaryDocument.create({
    data: { beneficiaryId: b.id, kind, uploadedById: userId, ...stored },
  });
  await audit({
    actorUserId: userId,
    action: "beneficiary.document.self_submitted",
    entityType: "BeneficiaryDocument",
    entityId: row.id,
    after: { kind, sizeBytes: stored.sizeBytes },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  // Notify the default social worker (if any) for review
  if (b.caseWorkerDefaultId) {
    await db.notification
      .create({
        data: {
          userId: b.caseWorkerDefaultId,
          titleFa: "سند جدید از پرتال همراه نور",
          bodyFa: `یک سند (${kind}) برای پرونده ${b.beneficiaryCode} بارگذاری شد.`,
          link: `/office/beneficiaries/${b.id}`,
        },
      })
      .catch(() => undefined);
  }
  return { documentId: row.id };
}

/** List own submitted documents (metadata only — download via office review). */
export async function myDocuments(userId: string) {
  const b = await ownBeneficiary(userId);
  const rows = await db.beneficiaryDocument.findMany({
    where: { beneficiaryId: b.id, deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, kind: true, mimeType: true, sizeBytes: true, createdAt: true },
  });
  return rows;
}

/** Request a profile change — office reviews before applying (§10). */
export async function requestProfileUpdate(
  userId: string,
  payload: Record<string, string | undefined>,
  note: string | undefined,
  meta: RequestMeta,
) {
  const b = await ownBeneficiary(userId);
  const row = await db.personUpdateRequest.create({
    data: {
      personId: b.personId,
      requestedByUserId: userId,
      payloadJson: JSON.stringify(payload),
      note,
    },
  });
  await audit({
    actorUserId: userId,
    action: "person.update_requested",
    entityType: "Person",
    entityId: b.personId,
    after: { requestId: row.id, fields: Object.keys(payload) },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { requestId: row.id };
}
