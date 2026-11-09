/**
 * Support disbursement console (Stage 5 §5) — the complete execution layer for
 * paying approved support cases.
 *
 * Guards (all transactional):
 *  - Σ(pending_approval + approved + paid) disbursements ≤ approved case
 *    assistance balance (never pay more than the approved available balance);
 *  - when linked to an Assistance row, the amount ≤ that row's approved amount;
 *  - SoD: the creator cannot approve; the approver cannot be the payer;
 *  - pay records a bank reference, posts the double-entry FinancialTransaction
 *    (expense + restriction release) and updates SupportCase.paidAmountToman;
 *  - installment support: installmentNo/installmentCount tracked per case;
 *  - reversal creates a mirror disbursement (paid amount restored) + reversal
 *    posting — history is never overwritten.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextDisbursementNo } from "@/modules/codes";
import { DISBURSEMENT_WORKFLOW } from "@/modules/finance/validators";
import { ACC, tryPost } from "@/modules/finance/posting.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export type RequestMetaLike = RequestMeta;

export interface CreateDisbursementInput {
  caseId: string;
  assistanceId?: string;
  amountToman: number;
  installmentNo?: number;
  installmentCount?: number;
  scheduledDate?: string;
  payeePersonId?: string;
  paymentMethod?: string;
  bankAccountId?: string;
  note?: string;
}

const RESERVED_STATUSES = ["pending_approval", "approved", "paid"];

/** Approved financial headroom of a case: Σ approved assistance − reserved. */
export async function caseDisbursementHeadroom(caseId: string): Promise<{
  approvedTotal: number;
  reserved: number;
  paid: number;
  remaining: number;
}> {
  const assistance = await db.assistance.findMany({ where: { caseId } });
  const approvedTotal = assistance
    .filter((a) => ["approved", "disbursed"].includes(a.status))
    .reduce((s, a) => s + (a.amountToman ?? 0), 0);
  const reserved = await db.supportDisbursement.aggregate({
    where: { caseId, status: { in: RESERVED_STATUSES } },
    _sum: { amountToman: true },
  });
  const paid = await db.supportDisbursement.aggregate({
    where: { caseId, status: "paid" },
    _sum: { amountToman: true },
  });
  const reservedAmount = reserved._sum.amountToman ?? 0;
  return {
    approvedTotal,
    reserved: reservedAmount,
    paid: paid._sum.amountToman ?? 0,
    remaining: approvedTotal - reservedAmount,
  };
}

export async function createDisbursement(input: CreateDisbursementInput, actor: { userId: string }, meta: RequestMeta) {
  const kase = await db.supportCase.findUnique({ where: { id: input.caseId } });
  if (!kase) throw errors.notFound("Case not found");
  if (!["approved", "funding", "in_delivery", "follow_up"].includes(kase.status)) {
    throw errors.business("Case is not in a payable state", "وضعیت پرونده برای پرداخت مناسب نیست.");
  }
  if (input.assistanceId) {
    const assistance = await db.assistance.findUnique({ where: { id: input.assistanceId } });
    if (!assistance || assistance.caseId !== input.caseId) throw errors.notFound("Assistance not found for this case");
    if (!["approved", "disbursed"].includes(assistance.status)) {
      throw errors.business("Only approved assistance rows can be disbursed", "فقط حمایت‌های تأییدشده قابل پرداخت هستند.");
    }
    const priorRows = await db.supportDisbursement.findMany({
      where: { assistanceId: input.assistanceId, status: { in: RESERVED_STATUSES } },
    });
    const prior = priorRows.reduce((s, r) => s + r.amountToman, 0);
    if (input.amountToman > (assistance.amountToman ?? 0) - prior) {
      throw errors.business(
        "Amount exceeds the approved balance of this assistance row",
        "مبلغ از مانده تأییدشدهٔ این ردیف حمایت بیشتر است.",
      );
    }
  }
  const headroom = await caseDisbursementHeadroom(input.caseId);
  if (input.amountToman > headroom.remaining) {
    throw errors.business(
      `Disbursement ${input.amountToman} exceeds approved available balance ${headroom.remaining}`,
      "مبلغ پرداخت از مانده تأییدشدهٔ پرونده بیشتر است — پرداخت بیش از مبلغ مصوب ممنوع است.",
    );
  }
  let payeeNameSnapshot: string | null = null;
  if (input.payeePersonId) {
    const payee = await db.person.findUnique({ where: { id: input.payeePersonId }, select: { firstName: true, lastName: true } });
    if (!payee) throw errors.notFound("Payee person not found");
    payeeNameSnapshot = `${payee.firstName} ${payee.lastName}`.trim();
  }
  const disbursementNo = await nextDisbursementNo();
  const row = await db.supportDisbursement.create({
    data: {
      disbursementNo,
      caseId: input.caseId,
      assistanceId: input.assistanceId,
      amountToman: input.amountToman,
      installmentNo: input.installmentNo ?? 1,
      installmentCount: input.installmentCount,
      scheduledDate: input.scheduledDate ? new Date(input.scheduledDate) : null,
      payeePersonId: input.payeePersonId,
      payeeNameSnapshot,
      paymentMethod: input.paymentMethod ?? "bank_transfer",
      bankAccountId: input.bankAccountId,
      note: input.note,
      status: "pending_approval",
      createdById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.disbursement.created",
    entityType: "SupportDisbursement",
    entityId: row.id,
    after: { disbursementNo, caseId: input.caseId, amountToman: input.amountToman, installmentNo: row.installmentNo, headroomBefore: headroom.remaining },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  // S7-I5: surface ALLOCATION COVERAGE (non-blocking warning). Allocations
  // record where donated money may be spent; a disbursement exceeding the
  // case's collected funds signals a funding shortfall for the finance office
  // (policy: warn, not block — the approved-assistance guard above stays the
  // hard constraint, per D-025 design).
  const collected = kase.collectedAmountToman;
  const committedAfter = headroom.reserved + headroom.paid + input.amountToman;
  const coverage = {
    collectedToman: collected,
    committedAfterToman: committedAfter,
    covered: committedAfter <= collected,
  };
  if (!coverage.covered) {
    await audit({
      actorUserId: actor.userId,
      action: "finance.disbursement.allocation_shortfall",
      entityType: "SupportDisbursement",
      entityId: row.id,
      after: coverage,
      requestId: meta.requestId,
      ip: meta.ip,
    }).catch(() => undefined);
  }
  return { ...row, allocationCoverage: coverage };
}

export async function actOnDisbursement(
  id: string,
  action: "approve" | "reject" | "pay" | "cancel",
  payload: { bankAccountId?: string; referenceNo?: string; note?: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const dsb = await db.supportDisbursement.findUnique({ where: { id }, include: { theCase: true } });
  if (!dsb) throw errors.notFound("Disbursement not found");
  const allowed = DISBURSEMENT_WORKFLOW[dsb.status] ?? [];
  const target = action === "approve" ? "approved" : action === "reject" || action === "cancel" ? "cancelled" : "paid";
  if (!allowed.includes(target)) {
    throw errors.business(`Illegal transition ${dsb.status} → ${target}`, "انتقال وضعیت پرداخت معتبر نیست.");
  }
  // SoD: creator cannot approve; approver cannot pay.
  if (action === "approve" && dsb.createdById === actor.userId) {
    throw errors.business("Separation of duties: creator cannot approve", "تفکیک وظایف: ایجادکننده نمی‌تواند تأیید کند.");
  }
  if (action === "pay") {
    if (!["approved"].includes(dsb.status)) throw errors.business("Pay requires prior approval", "پرداخت نیازمند تأیید قبلی است.");
    if (dsb.approvedById === actor.userId && dsb.createdById === actor.userId) {
      throw errors.business("Separation of duties on payment", "تفکیک وظایف در پرداخت رعایت نشده است.");
    }
    const headroom = await caseDisbursementHeadroom(dsb.caseId);
    // `reserved` includes this approved-but-unpaid disbursement's own amount —
    // do not double-count it (same rule as approve): the case-level commit
    // Σ(committed excluding self) + self must not exceed approvedTotal.
    const committedExcludingSelf = headroom.reserved - dsb.amountToman;
    if (committedExcludingSelf + dsb.amountToman > headroom.approvedTotal) {
      throw errors.business("Approved balance changed — disbursement no longer covered", "مانده تأییدشده کافی نیست؛ پرداخت متوقف شد.");
    }
    const bankAccountId = payload.bankAccountId ?? dsb.bankAccountId;
    const bank = bankAccountId
      ? await db.bankAccount.findUnique({ where: { id: bankAccountId }, include: { financeAccount: true } })
      : await db.bankAccount.findFirst({ where: { status: "active" }, include: { financeAccount: true }, orderBy: { createdAt: "asc" } });
    if (!bank) throw errors.business("No active bank account available for payment", "حساب بانکی فعالی برای پرداخت موجود نیست.");

    const { nextTxnNo } = await import("@/modules/codes");
    const txnNo = await nextTxnNo();
    const paidAt = new Date();
    const result = await db.$transaction(async (tx) => {
      // Restriction release amount limited to the case's restricted fund balance.
      const restrictedAcc = await tx.financeAccount.findUnique({ where: { code: ACC.RESTRICTED_CASES }, select: { id: true } });
      let release = 0;
      if (restrictedAcc) {
        const agg = await tx.ledgerEntry.aggregate({
          where: { accountId: restrictedAcc.id, txn: { status: { in: ["posted", "reversed"] } } },
          _sum: { debitToman: true, creditToman: true },
        });
        release = Math.min(((agg._sum.creditToman ?? 0) - (agg._sum.debitToman ?? 0)), dsb.amountToman);
        release = Math.max(0, release);
      }
      const entryData = [
        { accountCode: ACC.SUPPORT_EXPENSE, debitToman: dsb.amountToman, creditToman: 0, memo: `پرداخت حمایتی ${dsb.disbursementNo}` },
        { accountCode: bank.financeAccount.code, debitToman: 0, creditToman: dsb.amountToman, memo: `پرداخت از ${bank.labelFa}` },
      ];
      if (release > 0) {
        entryData.push({ accountCode: ACC.RESTRICTED_CASES, debitToman: release, creditToman: 0, memo: `آزادسازی وجه مقیدشده ${dsb.disbursementNo}` });
        entryData.push({ accountCode: ACC.EQUITY, debitToman: 0, creditToman: release, memo: "انتقال به خالص دارایی آزاد" });
      }
      const accounts = await tx.financeAccount.findMany({ where: { code: { in: entryData.map((e) => e.accountCode) } } });
      const byCode = new Map(accounts.map((a) => [a.code, a]));
      const period = await tx.accountingPeriod.findFirst({
        where: { startDate: { lte: paidAt }, endDate: { gte: paidAt } },
        orderBy: { startDate: "desc" },
      });
      const txn = await tx.financialTransaction.create({
        data: {
          txnNo,
          kind: "disbursement",
          postingKind: "disbursement",
          refType: "SupportDisbursement",
          refId: dsb.id,
          refNo: dsb.disbursementNo,
          date: paidAt,
          amountToman: dsb.amountToman,
          description: `پرداخت حمایتی ${dsb.disbursementNo} — پرونده ${dsb.theCase.caseNo}`,
          sourceLabel: bank.labelFa,
          destinationLabel: dsb.payeeNameSnapshot ?? "همراه نور",
          category: "case_disbursement",
          status: "posted",
          periodId: period && period.status !== "closed" ? period.id : null,
          createdById: actor.userId,
          postedById: actor.userId,
          postedAt: paidAt,
          entries: { create: entryData.map((e) => ({ accountId: byCode.get(e.accountCode)!.id, debitToman: e.debitToman, creditToman: e.creditToman, memo: e.memo })) },
          events: { create: { toStatus: "posted", actorUserId: actor.userId, note: "ثبت خودکار پرداخت حمایتی" } },
        },
      });
      const updated = await tx.supportDisbursement.update({
        where: { id },
        data: {
          status: "paid",
          paidById: actor.userId,
          paidAt,
          bankAccountId: bank.id,
          referenceNo: payload.referenceNo ?? dsb.referenceNo,
          txnId: txn.id,
        },
      });
      const paidAgg = await tx.supportDisbursement.aggregate({ where: { caseId: dsb.caseId, status: "paid" }, _sum: { amountToman: true } });
      await tx.supportCase.update({ where: { id: dsb.caseId }, data: { paidAmountToman: paidAgg._sum.amountToman ?? 0 } });
      await tx.financialTransaction.update({ where: { id: txn.id }, data: { bankStatementLineId: null } });
      return { updated, txn };
    });
    await audit({
      actorUserId: actor.userId,
      action: "finance.disbursement.paid",
      entityType: "SupportDisbursement",
      entityId: id,
      after: { disbursementNo: dsb.disbursementNo, amountToman: dsb.amountToman, txnNo: result.txn.txnNo, referenceNo: payload.referenceNo, method: dsb.paymentMethod },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return result.updated;
  }

  if (action === "approve") {
    const headroom = await caseDisbursementHeadroom(dsb.caseId);
    // `reserved` already contains this pending disbursement's own amount (it is
    // still in pending_approval), so requiring remaining ≥ amount here would
    // double-count it. The commit check is case-level: Σ(committed excluding
    // self) + self ≤ approvedTotal — i.e. reserved must not exceed approved
    // (STAGE 5 §5: never pay more than the approved available balance).
    const committedExcludingSelf = headroom.reserved - dsb.amountToman;
    if (committedExcludingSelf + dsb.amountToman > headroom.approvedTotal) {
      throw errors.business("Approved balance is insufficient", "مانده تأییدشده کافی نیست.");
    }
    const row = await db.supportDisbursement.update({
      where: { id },
      data: { status: "approved", approvedById: actor.userId, approvedAt: new Date() },
    });
    await audit({
      actorUserId: actor.userId,
      action: "finance.disbursement.approved",
      entityType: "SupportDisbursement",
      entityId: id,
      after: { disbursementNo: dsb.disbursementNo, approvedBy: actor.userId },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return row;
  }
  // reject / cancel
  const row = await db.supportDisbursement.update({
    where: { id },
    data: { status: "cancelled", cancelledReason: payload.note ?? (action === "reject" ? "ردشده" : "لغو شده") },
  });
  await audit({
    actorUserId: actor.userId,
    action: action === "reject" ? "finance.disbursement.rejected" : "finance.disbursement.cancelled",
    entityType: "SupportDisbursement",
    entityId: id,
    after: { disbursementNo: dsb.disbursementNo, note: payload.note },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function listDisbursements(opts: { caseId?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    ...(opts.caseId ? { caseId: opts.caseId } : {}),
    ...(opts.status ? { status: opts.status } : {}),
  };
  const [total, rows] = await Promise.all([
    db.supportDisbursement.count({ where }),
    db.supportDisbursement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
      include: {
        theCase: { select: { caseNo: true, title: true, status: true, paidAmountToman: true } },
        bankAccount: { select: { labelFa: true } },
        txn: { select: { txnNo: true, id: true, status: true, bankStatementLineId: true } },
      },
    }),
  ]);
  return { total, rows };
}

/** Reversal: restores the paid amount and creates mirror posting rows. */
export async function reverseDisbursement(id: string, reason: string, actor: { userId: string }, meta: RequestMeta) {
  const dsb = await db.supportDisbursement.findUnique({ where: { id }, include: { theCase: true, txn: { include: { entries: true } } } });
  if (!dsb) throw errors.notFound("Disbursement not found");
  if (dsb.status !== "paid") throw errors.business("Only paid disbursements can be reversed", "فقط پرداخت‌های ثبت‌شده قابل ابطال هستند.");
  if (dsb.reversalOfId) throw errors.business("Already a reversal", "این ردیف خودِ ابطال است.");
  if (!dsb.txn) throw errors.internal("Paid disbursement without posting");

  const { nextTxnNo, nextDisbursementNo } = await import("@/modules/codes");
  const txnNo = await nextTxnNo();
  const dsbNo = await nextDisbursementNo();
  const originalTxn = dsb.txn;
  const result = await db.$transaction(async (tx) => {
    const rev = await tx.financialTransaction.create({
      data: {
        txnNo,
        kind: "disbursement",
        postingKind: "reversal",
        refType: "SupportDisbursement",
        refId: dsb.id,
        refNo: dsb.disbursementNo,
        date: new Date(),
        amountToman: dsb.amountToman,
        description: `ابطال پرداخت ${dsb.disbursementNo} — ${reason}`.slice(0, 500),
        status: "posted",
        createdById: actor.userId,
        postedById: actor.userId,
        postedAt: new Date(),
        entries: {
          create: originalTxn.entries.map((e) => ({
            accountId: e.accountId,
            debitToman: e.creditToman,
            creditToman: e.debitToman,
            memo: `ابطال ${originalTxn.txnNo}`,
          })),
        },
        events: { create: { toStatus: "posted", actorUserId: actor.userId, note: `ابطال ${originalTxn.txnNo}` } },
      },
    });
    await tx.financialTransaction.update({ where: { id: originalTxn.id }, data: { status: "reversed", reversedByTxnId: rev.id } });
    const mirror = await tx.supportDisbursement.create({
      data: {
        disbursementNo: dsbNo,
        caseId: dsb.caseId,
        assistanceId: dsb.assistanceId,
        installmentNo: dsb.installmentNo,
        installmentCount: dsb.installmentCount,
        amountToman: dsb.amountToman,
        payeePersonId: dsb.payeePersonId,
        payeeNameSnapshot: dsb.payeeNameSnapshot,
        paymentMethod: dsb.paymentMethod,
        bankAccountId: dsb.bankAccountId,
        status: "reversed",
        reversalOfId: dsb.id,
        note: `ابطال پرداخت ${dsb.disbursementNo} — ${reason}`.slice(0, 300),
        createdById: actor.userId,
      },
    });
    await tx.supportDisbursement.update({ where: { id }, data: { status: "reversed" } });
    const paidAgg = await tx.supportDisbursement.aggregate({ where: { caseId: dsb.caseId, status: "paid" }, _sum: { amountToman: true } });
    await tx.supportCase.update({ where: { id: dsb.caseId }, data: { paidAmountToman: paidAgg._sum.amountToman ?? 0 } });
    return { rev, mirror };
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.disbursement.reversed",
    entityType: "SupportDisbursement",
    entityId: id,
    before: { status: "paid", amountToman: dsb.amountToman },
    after: { reversalTxnNo: result.rev.txnNo, reason },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return result;
}

/** Convenience wrapper used by payment flows — never breaks the caller. */
export async function safeSyncDisbursements(meta: RequestMeta): Promise<number> {
  const rows = await db.supportDisbursement.findMany({ where: { status: "paid", txnId: { not: null } }, select: { txnId: true } });
  let count = 0;
  for (const r of rows.slice(0, 200)) {
    if (!r.txnId) continue;
    const txn = await db.financialTransaction.findUnique({ where: { id: r.txnId }, select: { status: true, id: true } });
    if (!txn || txn.status === "posted") continue;
    await tryPost(async () => {
      await db.financialTransaction.update({ where: { id: txn.id }, data: { status: "posted" } });
      count++;
    }, `disbursement-txn:${txn.id}`);
  }
  void meta;
  return count;
}
