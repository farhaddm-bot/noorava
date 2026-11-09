/**
 * Bank reconciliation (Stage 5 §6) — bank account management, documented CSV
 * statement import, matching (amount + date window / reference / bank id) with
 * suggested candidates, manual-first matching with audit trail.
 *
 * An unmatched bank transaction is NEVER auto-invalidated: it stays
 * `unmatched` until a human matches it or explicitly marks it ignored.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { nextImportNo } from "@/modules/codes";
import type { RequestMeta } from "@/modules/identity/auth.service";

export interface CreateBankInput {
  labelFa: string;
  bankName: string;
  accountNumberMasked: string;
  sheba?: string;
  branchName?: string;
  openingBalanceToman: number;
}

/** Creates a BankAccount + its linked asset FinanceAccount atomically. */
export async function createBankAccount(input: CreateBankInput, actor: { userId: string }, meta: RequestMeta) {
  const existingLabel = await db.bankAccount.findFirst({ where: { labelFa: input.labelFa, status: "active" } });
  if (existingLabel) throw errors.conflict("A bank account with this label exists", "حساب بانکی با این عنوان موجود است.");
  const lastAsset = await db.financeAccount.findFirst({ where: { code: { startsWith: "1011" } }, orderBy: { code: "desc" } });
  const code = `1011${String((lastAsset ? Number.parseInt(lastAsset.code.slice(4), 10) : 0) + 1).padStart(2, "0")}`;
  const parent = await db.financeAccount.findUnique({ where: { code: "1010" } });
  if (!parent) throw errors.internal("Chart of accounts missing 1010 (banks parent)");
  const row = await db.$transaction(async (tx) => {
    const acc = await tx.financeAccount.create({
      data: {
        code,
        nameFa: `${input.bankName} — ${input.accountNumberMasked}`,
        classification: "asset",
        normalSide: "debit",
        kind: "bank",
        parentAccountId: parent.id,
        bankAccountId: null,
        createdById: actor.userId,
      },
    });
    const bank = await tx.bankAccount.create({
      data: {
        labelFa: input.labelFa,
        bankName: input.bankName,
        accountNumberMasked: input.accountNumberMasked,
        sheba: input.sheba || null,
        branchName: input.branchName,
        openingBalanceToman: input.openingBalanceToman,
        accountId: acc.id,
      },
    });
    await tx.financeAccount.update({ where: { id: acc.id }, data: { bankAccountId: bank.id } });
    return bank;
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.bank.created",
    entityType: "BankAccount",
    entityId: row.id,
    after: { labelFa: row.labelFa, bankName: row.bankName, linkedCode: code },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function listBankAccounts() {
  return db.bankAccount.findMany({
    where: { status: "active" },
    include: { financeAccount: { select: { code: true, nameFa: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/** Live book balance of a bank account: opening + Σ posted entries. */
export async function bankBookBalance(bankAccountId: string): Promise<number> {
  const bank = await db.bankAccount.findUnique({ where: { id: bankAccountId }, select: { accountId: true, openingBalanceToman: true } });
  if (!bank) throw errors.notFound("Bank account not found");
  const agg = await db.ledgerEntry.aggregate({
    where: { accountId: bank.accountId, txn: { status: { in: ["posted", "reversed"] } } },
    _sum: { debitToman: true, creditToman: true },
  });
  return bank.openingBalanceToman + (agg._sum.debitToman ?? 0) - (agg._sum.creditToman ?? 0);
}

// ---------------------------------------------------------------------------
// CSV statement import
// ---------------------------------------------------------------------------
export interface ParsedLine {
  lineNo: number;
  txnDate: Date;
  direction: "in" | "out";
  amountToman: number;
  referenceNo: string | null;
  description: string | null;
  externalId: string | null;
}

/** Parses the documented CSV: date,amount,reference,description[,direction,external_id]
 *  Persian digits are normalized; a signed amount implies direction; `in/out`
 *  column overrides. Header row optional (auto-detected). */
export function parseStatementCsv(csv: string): ParsedLine[] {
  const normalizeFa = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const out: ParsedLine[] = [];
  let seq = 0;
  for (const raw of lines) {
    const cols = raw.split(",").map((c) => c.trim());
    if (cols.length < 4) continue;
    const dateCol = normalizeFa(cols[0]!);
    if (!/^\d{4}-\d{2}-\d{2}/.test(dateCol)) continue; // header or garbage line
    const amountRaw = normalizeFa(cols[1]!).replace(/[,\s٬،]/g, "");
    const amount = Number.parseInt(amountRaw, 10);
    if (!Number.isFinite(amount) || amount === 0) continue;
    let direction: "in" | "out";
    let magnitude = Math.abs(amount);
    const dirCol = (cols[4] ?? "").toLowerCase();
    if (dirCol === "in" || dirCol === "out") direction = dirCol as "in" | "out";
    else if (dirCol === "درآمد" || dirCol === "واریز") direction = "in";
    else if (dirCol === "برداشت" || dirCol === "هزینه") direction = "out";
    else direction = amount > 0 ? "in" : "out";
    seq += 1;
    out.push({
      lineNo: seq,
      txnDate: new Date(`${dateCol.slice(0, 10)}T00:00:00.000Z`),
      direction,
      amountToman: magnitude,
      referenceNo: cols[2] || null,
      description: (cols[3] || null)?.slice(0, 200) ?? null,
      externalId: (cols[5] || null)?.slice(0, 80) ?? null,
    });
  }
  return out;
}

export async function importStatement(
  bankAccountId: string,
  input: { csv: string; periodStart: string; periodEnd: string },
  actor: { userId: string },
  meta: RequestMeta,
) {
  const bank = await db.bankAccount.findUnique({ where: { id: bankAccountId } });
  if (!bank || bank.status !== "active") throw errors.notFound("Bank account not found");
  const parsed = parseStatementCsv(input.csv);
  if (parsed.length === 0) throw errors.validation("No valid statement rows found (documented CSV: date,amount,reference,description[,direction,external_id])");
  const checksum = await import("node:crypto").then((c) => c.createHash("sha256").update(input.csv).digest("hex"));
  const duplicate = await db.bankStatementImport.findFirst({ where: { bankAccountId, checksum } });
  if (duplicate) throw errors.conflict("This statement file was already imported", "این فایل صورت‌حساب قبلاً وارد شده است.");

  const importNo = await nextImportNo();
  const created = await db.$transaction(async (tx) => {
    const imp = await tx.bankStatementImport.create({
      data: {
        importNo,
        bankAccountId,
        periodStart: new Date(input.periodStart),
        periodEnd: new Date(input.periodEnd),
        fileName: `statement-${importNo}.csv`,
        checksum,
        rowCount: parsed.length,
        format: "csv",
        importedById: actor.userId,
      },
    });
    for (const line of parsed) {
      await tx.bankStatementLine.create({
        data: {
          importId: imp.id,
          bankAccountId,
          lineNo: line.lineNo,
          txnDate: line.txnDate,
          direction: line.direction,
          amountToman: line.amountToman,
          referenceNo: line.referenceNo,
          description: line.description,
          externalId: line.externalId,
        },
      });
    }
    return imp;
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.bank.statement_imported",
    entityType: "BankStatementImport",
    entityId: created.id,
    after: { importNo, rowCount: parsed.length, bankAccountId },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return { ...created, parsed: parsed.length };
}

// ---------------------------------------------------------------------------
// Matching engine
// ---------------------------------------------------------------------------
export interface MatchCandidate {
  txnId: string;
  txnNo: string;
  date: Date;
  amountToman: number;
  kind: string;
  description: string;
  rule: "reference" | "amount_date" | "bank_id";
}

/** Suggested posted transactions for an unmatched line, best rule first. */
export async function suggestMatches(lineId: string): Promise<MatchCandidate[]> {
  const line = await db.bankStatementLine.findUnique({ where: { id: lineId } });
  if (!line) throw errors.notFound("Statement line not found");
  if (line.status !== "unmatched") return [];

  const candidates: MatchCandidate[] = [];
  const base = {
    status: "posted",
    kind: { in: ["income", "expense", "transfer", "refund", "payment", "disbursement"] },
  };
  // Rule 1: reference number equality (bank reference ↔ recorded reference)
  const bankFinanceId = await bankAccountFinanceId(line.bankAccountId);
  if (line.referenceNo) {
    const rows = await db.financialTransaction.findMany({
      where: { ...base, OR: [{ refNo: line.referenceNo }, { description: { contains: line.referenceNo } }] },
      include: { entries: { include: { account: { select: { id: true, kind: true } } } } },
      take: 10,
    });
    for (const t of rows) {
      if (bankFinanceId && t.entries.some((e) => e.account.id === bankFinanceId)) {
        candidates.push({ txnId: t.id, txnNo: t.txnNo, date: t.date, amountToman: t.amountToman, kind: t.kind, description: t.description, rule: "reference" });
      }
    }
  }
  // Rule 2: amount + ±3-day window
  const from = new Date(line.txnDate.getTime() - 3 * 86_400_000);
  const to = new Date(line.txnDate.getTime() + 3 * 86_400_000);
  const near = await db.financialTransaction.findMany({
    where: { ...base, amountToman: line.amountToman, date: { gte: from, lte: to } },
    take: 30,
    orderBy: { date: "desc" }, // newest first — most recent postings are likeliest
  });
  for (const t of near) {
    if (!candidates.some((c) => c.txnId === t.id)) {
      candidates.push({ txnId: t.id, txnNo: t.txnNo, date: t.date, amountToman: t.amountToman, kind: t.kind, description: t.description, rule: "amount_date" });
    }
  }
  return candidates;
}

async function bankAccountFinanceId(bankAccountId: string): Promise<string | null> {
  const bank = await db.bankAccount.findUnique({ where: { id: bankAccountId }, select: { accountId: true } });
  return bank?.accountId ?? null;
}

export async function listStatementLines(bankAccountId: string | undefined, status: string | undefined, importId: string | undefined) {
  const where = {
    ...(bankAccountId ? { bankAccountId } : {}),
    ...(status ? { status } : {}),
    ...(importId ? { importId } : {}),
  };
  return db.bankStatementLine.findMany({
    where,
    orderBy: [{ txnDate: "asc" }, { lineNo: "asc" }],
    take: 400,
    include: {
      import: { select: { importNo: true } },
      matchedTxn: { select: { txnNo: true, id: true, description: true } },
      bankAccount: { select: { labelFa: true, bankName: true } },
    },
  });
}

export async function listImports(bankAccountId?: string) {
  return db.bankStatementImport.findMany({
    ...(bankAccountId ? { where: { bankAccountId } } : {}),
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

/** Manual match with audit trail. */
export async function matchLine(lineId: string, txnId: string, actor: { userId: string }, meta: RequestMeta) {
  const line = await db.bankStatementLine.findUnique({ where: { id: lineId } });
  if (!line) throw errors.notFound("Statement line not found");
  if (line.status === "matched") throw errors.business("Line already matched", "این سطر قبلاً مطابقت داده شده است.");
  const txn = await db.financialTransaction.findUnique({ where: { id: txnId } });
  if (!txn) throw errors.notFound("Transaction not found");
  if (txn.status !== "posted") throw errors.business("Only posted transactions can be reconciled", "فقط تراکنش‌های ثبت‌شده قابل مغایرت‌گیری هستند.");

  // amount + direction sanity (inflow ↔ money INTO bank → debit side of bank)
  const financeId = await bankAccountFinanceId(line.bankAccountId);
  const entries = await db.ledgerEntry.findMany({ where: { txnId }, include: { account: { select: { id: true } } } });
  const bankEntry = entries.find((e) => e.account.id === financeId);
  if (!bankEntry) {
    throw errors.business("The transaction does not touch this bank account", "این تراکنش به این حساب بانکی مربوط نیست.");
  }
  const txnBankAmount = bankEntry.debitToman - bankEntry.creditToman; // + in / − out
  if (Math.abs(txnBankAmount) !== line.amountToman) {
    throw errors.business("Statement amount does not equal the transaction's bank-side amount", "مبلغ سطر بانک با مبلغ تراکنش در سمت بانکی برابر نیست.");
  }
  const txnDirection = txnBankAmount > 0 ? "in" : "out";
  if (txnDirection !== line.direction) {
    throw errors.business("Direction mismatch (in/out)", "جهت واریز/برداشت سطر بانک با تراکنش هم‌خوان نیست.");
  }

  const row = await db.bankStatementLine.update({
    where: { id: lineId },
    data: { status: "matched", matchRule: "manual", matchedTxnId: txnId, matchedById: actor.userId, matchedAt: new Date() },
  });
  await db.$transaction(async (tx) => {
    await tx.financialTransaction.update({ where: { id: txnId }, data: { bankStatementLineId: lineId } });
    const imp = await tx.bankStatementImport.update({
      where: { id: line.importId },
      data: { matchedCount: { increment: 1 } },
    });
    void imp;
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.bank.line_matched",
    entityType: "BankStatementLine",
    entityId: lineId,
    after: { txnId, txnNo: txn.txnNo, amountToman: line.amountToman, direction: line.direction, rule: "manual" },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

/** Explicit ignore (never implicit): stays auditable. */
export async function ignoreLine(lineId: string, note: string | undefined, actor: { userId: string }, meta: RequestMeta) {
  const line = await db.bankStatementLine.findUnique({ where: { id: lineId } });
  if (!line) throw errors.notFound("Statement line not found");
  if (line.status === "matched") throw errors.business("Unmatch first", "ابتدا مطابقت را لغو کنید.");
  const row = await db.bankStatementLine.update({
    where: { id: lineId },
    data: { status: "ignored", note: note ?? "بی‌اثر اعلام شد" },
  });
  await db.bankStatementImport.update({ where: { id: line.importId }, data: { ignoredCount: { increment: 1 } } });
  await audit({
    actorUserId: actor.userId,
    action: "finance.bank.line_ignored",
    entityType: "BankStatementLine",
    entityId: lineId,
    after: { note: row.note },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

/** Un-match (correction) — keeps full audit trail. */
export async function unmatchLine(lineId: string, actor: { userId: string }, meta: RequestMeta) {
  const line = await db.bankStatementLine.findUnique({ where: { id: lineId } });
  if (!line) throw errors.notFound("Statement line not found");
  if (line.status !== "matched") throw errors.business("Line is not matched", "این سطر در وضعیت مطابقت نیست.");
  const row = await db.bankStatementLine.update({
    where: { id: lineId },
    data: { status: "unmatched", matchedTxnId: null, matchedById: null, matchedAt: null, matchRule: null, note: "مطابقت لغو شد" },
  });
  if (line.matchedTxnId) {
    await db.financialTransaction.update({ where: { id: line.matchedTxnId }, data: { bankStatementLineId: null } });
    await db.bankStatementImport.update({ where: { id: line.importId }, data: { matchedCount: { decrement: 1 } } });
  }
  await audit({
    actorUserId: actor.userId,
    action: "finance.bank.line_unmatched",
    entityType: "BankStatementLine",
    entityId: lineId,
    before: { matchedTxnId: line.matchedTxnId },
    requestId: meta.requestId,
    ip: meta.ip,
  });
  return row;
}

export async function reconciliationSummary() {
  const [unmatched, matched, ignored, total] = await Promise.all([
    db.bankStatementLine.count({ where: { status: "unmatched" } }),
    db.bankStatementLine.count({ where: { status: "matched" } }),
    db.bankStatementLine.count({ where: { status: "ignored" } }),
    db.bankStatementLine.count(),
  ]);
  return { unmatched, matched, ignored, total };
}
