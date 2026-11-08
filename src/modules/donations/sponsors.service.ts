/**
 * Corporate sponsorship (Stage 3 §7–8).
 *
 * Sponsors are legal personas with authorized representatives. Portal access
 * is scoped, never role-spoofed: a representative's public UserRole carries
 * (CORPORATE_SPONSOR, scopeType="sponsor", scopeId=<sponsor id>) and every
 * portal read filters by that scopeId. Representative onboarding creates a
 * credential-less account plus a one-time password-set token surfaced once to
 * the administering officer (console-transport mode, same trust surface as
 * staff invitations).
 */
import { db } from "@/lib/db";
import { errors, AppError } from "@/lib/errors";
import { randomUUID } from "node:crypto";
import { tokenHash, newOpaqueToken } from "@/lib/auth/tokens";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";
import { nextSponsorCode, nextContractNo } from "@/modules/codes";
import { issueReceipt } from "@/modules/donations/donations.service";
import { dispatchNotification } from "@/modules/donations/notify.service";

const PHONE_RE = /^09\d{9}$/;

export interface SponsorInput {
  nameFa: string;
  nameEn?: string;
  legalType?: string;
  registrationNo?: string;
  economicCode?: string;
  legalNationalId?: string;
  website?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
}

export async function createSponsor(input: SponsorInput, actor: { userId: string }, meta: RequestMeta) {
  if (!input.nameFa?.trim()) throw errors.validation("nameFa required");
  const sponsor = await db.corporateSponsor.create({
    data: { ...input, nameFa: input.nameFa.trim(), sponsorCode: await nextSponsorCode(), createdById: actor.userId },
  });
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.created",
    entityType: "CorporateSponsor",
    entityId: sponsor.id,
    after: { sponsorCode: sponsor.sponsorCode, nameFa: sponsor.nameFa },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return sponsor;
}

export async function updateSponsor(id: string, input: Partial<SponsorInput> & { status?: string }, actor: { userId: string }, meta: RequestMeta) {
  const sponsor = await db.corporateSponsor.findUnique({ where: { id } });
  if (!sponsor || sponsor.deletedAt) throw errors.notFound("Sponsor not found");
  const { notes, status, ...rest } = input;
  const updated = await db.corporateSponsor.update({
    where: { id },
    data: { ...rest, ...(notes !== undefined ? { notes } : {}), ...(status ? { status } : {}) },
  });
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.updated",
    entityType: "CorporateSponsor",
    entityId: id,
    before: { status: sponsor.status },
    after: { status: updated.status },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return updated;
}

export async function listSponsors(opts: { q?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    deletedAt: null,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q ? { OR: [{ nameFa: { contains: opts.q } }, { sponsorCode: { contains: opts.q } }, { nameEn: { contains: opts.q } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.corporateSponsor.count({ where }),
    db.corporateSponsor.findMany({
      where,
      include: {
        _count: { select: { contracts: true, representatives: true } },
        contracts: { select: { totalCommittedToman: true, status: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
  ]);
  return {
    total,
    rows: rows.map((s) => ({
      id: s.id,
      sponsorCode: s.sponsorCode,
      nameFa: s.nameFa,
      nameEn: s.nameEn,
      status: s.status,
      phone: s.phone,
      email: s.email,
      contractCount: s._count.contracts,
      representativeCount: s._count.representatives,
      committedToman: s.contracts.filter((c) => c.status !== "terminated").reduce((a, c) => a + c.totalCommittedToman, 0),
    })),
  };
}

export async function getSponsorDetail(id: string) {
  const sponsor = await db.corporateSponsor.findUnique({
    where: { id },
    include: {
      representatives: { include: { person: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } } } },
      contracts: {
        include: { installments: { orderBy: { seq: "asc" } }, _count: { select: { installments: true } } },
        orderBy: { createdAt: "desc" },
      },
      documents: { where: { deletedAt: null } },
    },
  });
  if (!sponsor || sponsor.deletedAt) throw errors.notFound("Sponsor not found");
  const donations = await db.donation.findMany({
    where: { sponsorId: id },
    orderBy: { donatedAt: "desc" },
    take: 20,
    select: { id: true, donationNo: true, amountToman: true, status: true, donatedAt: true, type: true, receipt: { select: { receiptNo: true } } },
  });
  return { ...sponsor, donations };
}

// ---------------------------------------------------------------------------
// Representatives
// ---------------------------------------------------------------------------
export async function addRepresentative(
  sponsorId: string,
  input: { firstName: string; lastName: string; phone: string; email?: string; titleFa?: string; isPrimary?: boolean },
  actor: { userId: string },
  meta: RequestMeta,
): Promise<{ representativeId: string; setupToken?: string }> {
  const sponsor = await db.corporateSponsor.findUnique({ where: { id: sponsorId } });
  if (!sponsor || sponsor.deletedAt) throw errors.notFound("Sponsor not found");
  const phone = input.phone.replace(/[\s-]/g, "");
  if (!PHONE_RE.test(phone)) throw errors.validationFa("Valid mobile phone required", "شماره موبایل معتبر لازم است.");

  let person = await db.person.findUnique({ where: { phone } });
  if (!person) {
    person = await db.person.create({
      data: {
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        phone,
        email: input.email ?? null,
        preferredChannel: "email",
        verificationStatus: "unverified",
        registrationSource: "office",
        dedupKey: `sponsor-rep:${randomUUID()}`,
        relations: { create: [{ kind: "corporate_representative" }] },
      },
    });
  }
  const existingRep = await db.sponsorRepresentative.findUnique({
    where: { sponsorId_personId: { sponsorId, personId: person.id } },
  });
  if (existingRep && existingRep.status === "active") {
    throw errors.conflict("Person is already an active representative", "این شخص قبلاً نمایندهٔ فعال این سازمان است.");
  }

  // Link (or create) the public portal account — credential-less until the
  // one-time setup token is used. No insecure shortcuts.
  let user = await db.user.findFirst({ where: { OR: [{ phone }, ...(input.email ? [{ email: input.email.toLowerCase() }] : [])] } });
  let setupToken: string | undefined;
  if (!user) {
    user = await db.user.create({
      data: {
        personId: person.id,
        phone,
        email: input.email?.toLowerCase() ?? null,
        displayNameFa: `${person.firstName} ${person.lastName}`,
        status: "active",
      },
    });
    setupToken = newOpaqueToken();
    await db.verificationToken.create({
      data: {
        userId: user.id,
        identifier: input.email?.toLowerCase() ?? phone,
        kind: "password_reset",
        tokenHash: tokenHash(setupToken),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
  }

  const rep = existingRep
    ? await db.sponsorRepresentative.update({ where: { id: existingRep.id }, data: { status: "active", userId: user.id, revokedAt: null, titleFa: input.titleFa ?? existingRep.titleFa } })
    : await db.sponsorRepresentative.create({
        data: { sponsorId, personId: person.id, userId: user.id, titleFa: input.titleFa, isPrimary: input.isPrimary ?? false, invitedAt: new Date() },
      });

  // Scoped portal role — the ONLY way a public account sees sponsor data.
  const role = await db.role.findUnique({ where: { code: "CORPORATE_SPONSOR" } });
  if (role) {
    await db.userRole.upsert({
      where: { userId_roleId_scopeType_scopeId: { userId: user.id, roleId: role.id, scopeType: "sponsor", scopeId: sponsorId } },
      create: { userId: user.id, roleId: role.id, scopeType: "sponsor", scopeId: sponsorId },
      update: { scopeType: "sponsor", scopeId: sponsorId },
    });
  }
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.representative_added",
    entityType: "SponsorRepresentative",
    entityId: rep.id,
    after: { sponsorId, userId: user.id, setupIssued: Boolean(setupToken) },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { representativeId: rep.id, setupToken };
}

export async function revokeRepresentative(sponsorId: string, representativeId: string, actor: { userId: string }, meta: RequestMeta) {
  const rep = await db.sponsorRepresentative.findUnique({ where: { id: representativeId } });
  if (!rep || rep.sponsorId !== sponsorId) throw errors.notFound("Representative not found");
  await db.sponsorRepresentative.update({ where: { id: representativeId }, data: { status: "revoked", revokedAt: new Date(), revokedById: actor.userId } });
  if (rep.userId) {
    await db.userRole.deleteMany({ where: { userId: rep.userId, role: { code: "CORPORATE_SPONSOR" }, scopeId: sponsorId } });
  }
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.representative_revoked",
    entityType: "SponsorRepresentative",
    entityId: representativeId,
    after: { sponsorId },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Contracts, commitments, payment schedule
// ---------------------------------------------------------------------------
export interface ContractInput {
  titleFa: string;
  description?: string;
  totalCommittedToman: number;
  startsOn?: Date;
  endsOn?: Date;
  caseIds?: string[];
}

export async function createContract(sponsorId: string, input: ContractInput, actor: { userId: string }, meta: RequestMeta) {
  const sponsor = await db.corporateSponsor.findUnique({ where: { id: sponsorId } });
  if (!sponsor || sponsor.deletedAt) throw errors.notFound("Sponsor not found");
  if (!Number.isInteger(input.totalCommittedToman) || input.totalCommittedToman <= 0) {
    throw errors.validation("totalCommittedToman must be positive");
  }
  const contract = await db.sponsorContract.create({
    data: {
      contractNo: await nextContractNo(),
      sponsorId,
      titleFa: input.titleFa,
      description: input.description,
      totalCommittedToman: input.totalCommittedToman,
      startsOn: input.startsOn ?? null,
      endsOn: input.endsOn ?? null,
      createdById: actor.userId,
      cases: input.caseIds?.length ? { create: input.caseIds.slice(0, 20).map((caseId) => ({ caseId, addedById: actor.userId })) } : undefined,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.contract_created",
    entityType: "SponsorContract",
    entityId: contract.id,
    after: { contractNo: contract.contractNo, totalCommittedToman: contract.totalCommittedToman },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return contract;
}

/** Activate requires a second person (SoD: approver ≠ creator). */
export async function activateContract(contractId: string, actor: { userId: string }, meta: RequestMeta) {
  const contract = await db.sponsorContract.findUnique({ where: { id: contractId } });
  if (!contract) throw errors.notFound("Contract not found");
  if (contract.status !== "draft") throw errors.business("Only draft contracts activate", "فقط قرارداد پیش‌نویس قابل فعال‌سازی است.");
  if (contract.createdById === actor.userId) {
    throw errors.business("Separation of duties: creator cannot activate", "تفکیک وظایف: ایجادکننده نمی‌تواند قرارداد را فعال کند.");
  }
  const updated = await db.sponsorContract.update({
    where: { id: contractId },
    data: { status: "active", approvedById: actor.userId, approvedAt: new Date(), signedAt: contract.signedAt ?? new Date() },
  });
  await audit({ actorUserId: actor.userId, action: "sponsor.contract_activated", entityType: "SponsorContract", entityId: contractId, after: { status: "active" }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

export async function terminateContract(contractId: string, reason: string, actor: { userId: string }, meta: RequestMeta) {
  const contract = await db.sponsorContract.findUnique({ where: { id: contractId } });
  if (!contract) throw errors.notFound("Contract not found");
  if (!["draft", "active"].includes(contract.status)) throw errors.business("Contract cannot be terminated now", "این قرارداد در وضعیت فعلی قابل فسخ نیست.");
  const updated = await db.sponsorContract.update({
    where: { id: contractId },
    data: { status: "terminated", terminatedReason: reason },
  });
  await db.sponsorInstallment.updateMany({ where: { contractId, status: "pending" }, data: { status: "cancelled" } });
  await audit({ actorUserId: actor.userId, action: "sponsor.contract_terminated", entityType: "SponsorContract", entityId: contractId, after: { reason }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

/** Split the commitment into N equal monthly installments (regenerable while pending). */
export async function generateInstallments(contractId: string, count: number, firstDueOn: Date, actor: { userId: string }, meta: RequestMeta) {
  const contract = await db.sponsorContract.findUnique({ where: { id: contractId }, include: { installments: true } });
  if (!contract) throw errors.notFound("Contract not found");
  if (contract.status === "terminated") throw errors.business("Contract terminated", "قرارداد فسخ‌شده برنامه پرداخت ندارد.");
  const pending = contract.installments.filter((i) => i.status === "pending");
  if (count < 1 || count > 60) throw errors.validation("Installment count must be 1..60");
  if (!Number.isInteger(contract.totalCommittedToman / count)) {
    throw errors.business("Commitment must divide evenly for now", "مبلغ تعهد باید بر تعداد اقساط بخش‌پذیر باشد.");
  }
  await db.sponsorInstallment.deleteMany({ where: { contractId, id: { in: pending.map((p) => p.id) } } });
  const per = Math.floor(contract.totalCommittedToman / count);
  const rows: Array<{ contractId: string; seq: number; dueOn: Date; amountToman: number }> = [];
  for (let i = 1; i <= count; i++) {
    rows.push({ contractId, seq: i, dueOn: new Date(firstDueOn.getTime() + (i - 1) * 30 * 86_400_000), amountToman: per });
  }
  await db.sponsorInstallment.createMany({ data: rows });
  await audit({ actorUserId: actor.userId, action: "sponsor.installments_generated", entityType: "SponsorContract", entityId: contractId, after: { count, per }, requestId: meta.requestId, ip: meta.ip });
  return db.sponsorInstallment.findMany({ where: { contractId }, orderBy: { seq: "asc" } });
}

/** Pay an installment — records a verified corporate donation (evidence-based). */
export async function payInstallment(installmentId: string, actor: { userId: string }, meta: RequestMeta) {
  const inst = await db.sponsorInstallment.findUnique({ where: { id: installmentId }, include: { contract: { include: { sponsor: true, cases: true } } } });
  if (!inst) throw errors.notFound("Installment not found");
  if (inst.status === "paid") throw errors.business("Installment already paid", "این قسط قبلاً پرداخت شده است (idempotent guard).");
  if (inst.status === "cancelled") throw errors.business("Installment cancelled", "این قسط لغو شده است.");
  if (inst.contract.status !== "active") throw errors.business("Contract is not active", "قرارداد فعال نیست.");

  const { nextDonationNo } = await import("@/modules/codes");
  const donation = await db.donation.create({
    data: {
      donationNo: await nextDonationNo(),
      sponsorId: inst.contract.sponsorId,
      type: "corporate",
      restriction: inst.contract.cases.length > 0 ? "case" : "unrestricted",
      caseId: inst.contract.cases.length === 1 ? inst.contract.cases[0]!.caseId : null,
      isMonetary: true,
      amountToman: inst.amountToman,
      channel: "bank_transfer",
      status: "verified",
      donatedAt: new Date(),
      verifiedAt: new Date(),
      verifiedById: actor.userId,
      createdById: actor.userId,
      note: `قسط ${inst.seq} قرارداد ${inst.contract.contractNo}`,
    },
  });
  const receipt = await issueReceipt(donation.id, actor.userId, meta);
  await db.sponsorInstallment.update({ where: { id: installmentId }, data: { status: "paid", paidAt: new Date(), donationId: donation.id } });
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.installment_paid",
    entityType: "SponsorInstallment",
    entityId: installmentId,
    after: { donationNo: donation.donationNo, amountToman: inst.amountToman, receiptNo: receipt.receiptNo },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  // Milestone: half or full commitment reached
  const contract = await db.sponsorContract.findUnique({
    where: { id: inst.contractId },
    include: { installments: true },
  });
  if (contract) {
    const paid = contract.installments.filter((i) => i.status === "paid").reduce((a, i) => a + i.amountToman, 0);
    const percent = Math.floor((paid / contract.totalCommittedToman) * 100);
    if (percent === 50 || percent === 100) {
      await dispatchNotification({
        kind: "sponsorship_milestone",
        sponsorId: contract.sponsorId,
        titleFa: percent === 100 ? "تعهد سازمانی شما کامل شد" : "۵۰٪ تعهد سازمانی شما پرداخت شد",
        bodyFa: `قرارداد ${contract.contractNo} — پرداخت‌شده: ${paid.toLocaleString("en-US")} تومان از ${contract.totalCommittedToman.toLocaleString("en-US")} تومان.`,
        link: "/account/sponsorship",
        relatedType: "SponsorContract",
        relatedId: contract.id,
      });
    }
    if (contract.installments.every((i) => ["paid", "cancelled"].includes(i.status)) && contract.status === "active") {
      await db.sponsorContract.update({ where: { id: contract.id }, data: { status: "completed" } });
    }
  }
  return { donation, receipt };
}

export async function cancelInstallment(installmentId: string, actor: { userId: string }, meta: RequestMeta) {
  const inst = await db.sponsorInstallment.findUnique({ where: { id: installmentId } });
  if (!inst) throw errors.notFound("Installment not found");
  if (inst.status === "paid") throw errors.business("Paid installments cannot cancel — refund the donation instead", "قسط پرداخت‌شده لغو نمی‌شود؛ از فرایند بازگشت وجه استفاده کنید.");
  const updated = await db.sponsorInstallment.update({ where: { id: installmentId }, data: { status: "cancelled" } });
  await audit({ actorUserId: actor.userId, action: "sponsor.installment_cancelled", entityType: "SponsorInstallment", entityId: installmentId, after: { status: "cancelled" }, requestId: meta.requestId, ip: meta.ip });
  return updated;
}

// ---------------------------------------------------------------------------
// Sponsor portal (scoped reads) — data isolation by UserRole scope
// ---------------------------------------------------------------------------
export function sponsorScopeWhere(actor: { roles: Array<{ code: string; scopeType: string; scopeId: string }> }): string[] {
  return actor.roles.filter((r) => r.code === "CORPORATE_SPONSOR" && r.scopeType === "sponsor" && r.scopeId).map((r) => r.scopeId);
}

export async function sponsorPortalPayload(actor: { userId: string; roles: Array<{ code: string; scopeType: string; scopeId: string }> }) {
  const scoped = sponsorScopeWhere(actor);
  if (scoped.length === 0) {
    throw new AppError("PERMISSION_DENIED", "No sponsor scope on this account", "حساب شما به هیچ سازمان حامی متصل نیست.");
  }
  const sponsors = await db.corporateSponsor.findMany({
    where: { id: { in: scoped }, deletedAt: null },
    include: {
      contracts: {
        include: {
          installments: { orderBy: { seq: "asc" } },
          cases: true,
        },
        orderBy: { createdAt: "desc" },
      },
      documents: { where: { deletedAt: null }, select: { id: true, kind: true, createdAt: true, sizeBytes: true, mimeType: true, contractId: true } },
      representatives: { where: { status: "active" }, include: { person: { select: { firstName: true, lastName: true } } } },
    },
  });
  // Resolve linked case labels (caseId is a logical ref)
  const caseIds = [...new Set(sponsors.flatMap((s) => s.contracts.flatMap((c) => c.cases.map((cc) => cc.caseId))))];
  const caseRows = caseIds.length
    ? await db.supportCase.findMany({ where: { id: { in: caseIds } }, select: { id: true, caseNo: true, title: true, status: true } })
    : [];
  const caseById = new Map(caseRows.map((c) => [c.id, c]));
  const donations = await db.donation.findMany({
    where: { sponsorId: { in: scoped }, status: "verified" },
    orderBy: { donatedAt: "desc" },
    take: 50,
    select: { id: true, donationNo: true, amountToman: true, donatedAt: true, type: true, campaign: { select: { titleFa: true } }, receipt: { select: { receiptNo: true } } },
  });
  const committed = sponsors.flatMap((s) => s.contracts).filter((c) => c.status !== "terminated").reduce((a, c) => a + c.totalCommittedToman, 0);
  const paid = sponsors
    .flatMap((s) => s.contracts)
    .flatMap((c) => c.installments)
    .filter((i) => i.status === "paid")
    .reduce((a, i) => a + i.amountToman, 0);
  const donated = donations.reduce((a, d) => a + d.amountToman, 0);
  return {
    sponsors: sponsors.map((s) => ({
      id: s.id,
      sponsorCode: s.sponsorCode,
      nameFa: s.nameFa,
      status: s.status,
      contracts: s.contracts.map((c) => ({
        id: c.id,
        contractNo: c.contractNo,
        titleFa: c.titleFa,
        status: c.status,
        totalCommittedToman: c.totalCommittedToman,
        paidToman: c.installments.filter((i) => i.status === "paid").reduce((a, i) => a + i.amountToman, 0),
        installments: c.installments.map((i) => ({ id: i.id, seq: i.seq, dueOn: i.dueOn, amountToman: i.amountToman, status: i.status, paidAt: i.paidAt })),
        cases: c.cases.map((cc) => caseById.get(cc.caseId)).filter(Boolean),
      })),
      documents: s.documents,
      representatives: s.representatives.map((r) => ({ id: r.id, nameFa: `${r.person.firstName} ${r.person.lastName}`, titleFa: r.titleFa, isPrimary: r.isPrimary })),
    })),
    donations,
    totals: { committedToman: committed, paidToman: paid, donatedToman: donated },
  };
}
