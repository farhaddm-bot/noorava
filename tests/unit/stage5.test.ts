/**
 * Stage 5 unit tests — finance, accounting, reconciliation, transparency.
 * Owner checklist: accounting integrity, double-entry balancing, approval
 * policies, publication permissions (privacy scanner), reconciliation rules.
 */
import { describe, expect, test } from "bun:test";
import {
  requiredApprovals,
  DEFAULT_APPROVAL_POLICY,
  linesBalanced,
  SENSITIVE_KINDS,
} from "@/modules/finance/transactions.service";
import { parseStatementCsv } from "@/modules/finance/banks.service";
import { scanPrivacy } from "@/modules/finance/transparency.service";
import {
  DISBURSEMENT_WORKFLOW,
  DISBURSEMENT_STATUSES,
  TRANSPARENCY_WORKFLOW,
  TRANSPARENCY_STATUSES,
  txnCreateSchema,
  accountCreateSchema,
  disbursementCreateSchema,
} from "@/modules/finance/validators";
import { nextTxnNo, nextDisbursementNo, nextSnapshotNo, nextFindingNo, nextImportNo } from "@/modules/codes";
import { ACC } from "@/modules/finance/posting.service";

// ---------------------------------------------------------------------------
// Double-entry balancing (STAGE 5 §3)
// ---------------------------------------------------------------------------
describe("double-entry balancing", () => {
  test("balanced lines pass", () => {
    expect(linesBalanced([
      { debitToman: 500000, creditToman: 0 },
      { debitToman: 0, creditToman: 500000 },
    ])).toBe(true);
  });

  test("unbalanced lines fail", () => {
    expect(linesBalanced([
      { debitToman: 500000, creditToman: 0 },
      { debitToman: 0, creditToman: 400000 },
    ])).toBe(false);
  });

  test("zero-amount transactions fail", () => {
    expect(linesBalanced([
      { debitToman: 0, creditToman: 0 },
      { debitToman: 0, creditToman: 0 },
    ])).toBe(false);
  });

  test("single-sided lines fail", () => {
    expect(linesBalanced([{ debitToman: 100, creditToman: 0 }])).toBe(false);
  });

  test("multi-line split postings balance", () => {
    // disbursement: expense + restriction-release debit side, bank + equity credit side
    expect(linesBalanced([
      { debitToman: 3000, creditToman: 0 }, // expense
      { debitToman: 0, creditToman: 3000 }, // bank credit
      { debitToman: 2000, creditToman: 0 }, // restricted release
      { debitToman: 0, creditToman: 2000 }, // equity credit
    ])).toBe(true);
  });

  test("txn schema rejects unbalanced payloads", () => {
    const r = txnCreateSchema.safeParse({
      kind: "expense",
      date: "2026-11-01",
      description: "x",
      lines: [
        { accountCode: "5201", debitToman: 100, creditToman: 0 },
        { accountCode: "1021", debitToman: 0, creditToman: 90 },
      ],
    });
    expect(r.success).toBe(false);
  });

  test("txn schema rejects single-sided lines", () => {
    const r = txnCreateSchema.safeParse({
      kind: "expense",
      date: "2026-11-01",
      description: "x",
      lines: [
        { accountCode: "5201", debitToman: 100, creditToman: 50 },
        { accountCode: "1021", debitToman: 0, creditToman: 50 },
      ],
    });
    expect(r.success).toBe(false);
  });

  test("txn schema accepts a valid balanced expense", () => {
    const r = txnCreateSchema.safeParse({
      kind: "expense",
      date: "2026-11-01",
      description: "اجاره",
      category: "rent_utilities",
      lines: [
        { accountCode: "5201", debitToman: 1000000, creditToman: 0 },
        { accountCode: "1021", debitToman: 0, creditToman: 1000000 },
      ],
    });
    expect(r.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Approval policy engine (STAGE 5 §4)
// ---------------------------------------------------------------------------
describe("approval policy", () => {
  test("low-value needs one approval", () => {
    expect(requiredApprovals(10_000_000, "expense", DEFAULT_APPROVAL_POLICY)).toEqual({ levels: 1, requiresCeo: false });
  });

  test("mid-value needs two approvals", () => {
    expect(requiredApprovals(100_000_000, "expense", DEFAULT_APPROVAL_POLICY)).toEqual({ levels: 2, requiresCeo: false });
  });

  test("high-value needs CEO in the approver set", () => {
    expect(requiredApprovals(500_000_000, "expense", DEFAULT_APPROVAL_POLICY)).toEqual({ levels: 2, requiresCeo: true });
  });

  test("sensitive kinds (adjustment/refund) always require ≥2 levels", () => {
    for (const kind of SENSITIVE_KINDS) {
      expect(requiredApprovals(1_000_000, kind, DEFAULT_APPROVAL_POLICY).levels).toBeGreaterThanOrEqual(2);
    }
  });

  test("policy is configurable — stricter bands are honored", () => {
    const strict = [{ maxToman: 1_000_000, levels: 3 }, { maxToman: null, levels: 4, requiresCeo: true }];
    expect(requiredApprovals(900_000, "expense", strict)).toEqual({ levels: 3, requiresCeo: false });
    expect(requiredApprovals(2_000_000, "expense", strict)).toEqual({ levels: 4, requiresCeo: true });
  });

  test("boundary amounts fall into the correct band", () => {
    expect(requiredApprovals(50_000_000, "expense", DEFAULT_APPROVAL_POLICY).levels).toBe(1);
    expect(requiredApprovals(50_000_001, "expense", DEFAULT_APPROVAL_POLICY).levels).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Bank statement CSV parsing (STAGE 5 §6)
// ---------------------------------------------------------------------------
describe("statement CSV parser", () => {
  test("parses documented format with header skipped", () => {
    const csv = [
      "date,amount,reference,description",
      "2026-11-01,50000000,REF-8812,deposit",
      "2026-11-03,-2400000,REF-8813,transfer out",
    ].join("\n");
    const rows = parseStatementCsv(csv);
    expect(rows.length).toBe(2);
    expect(rows[0]).toMatchObject({ direction: "in", amountToman: 50_000_000, referenceNo: "REF-8812" });
    expect(rows[1]).toMatchObject({ direction: "out", amountToman: 2_400_000 });
  });

  test("Persian digits + thousands separators normalize fully", () => {
    // After digit normalization the date is interpreted as the documented
    // Gregorian YYYY-MM-DD; Persian ٬ thousands separator is stripped too.
    const rows = parseStatementCsv("2026-11-09,۵۰۰٬۰۰۰,REF-1,واریز");
    expect(rows.length).toBe(1);
    expect(rows[0]!.amountToman).toBe(500_000);
  });

  test("Arabic-Indic digits parse too", () => {
    const rows = parseStatementCsv("2026-11-02,٧٥٠٠٠,REF-2,واریز");
    expect(rows.length).toBe(1);
    expect(rows[0]!.amountToman).toBe(75_000);
    expect(rows[0]!.direction).toBe("in");
  });

  test("explicit direction column overrides sign", () => {
    const rows = parseStatementCsv("2026-11-05,700000,REF-3,charge,in");
    expect(rows[0]!.direction).toBe("in");
    expect(rows[0]!.amountToman).toBe(700_000);
  });

  test("garbage lines are skipped, line numbers stay sequential", () => {
    const csv = ["", "not,a,valid,row", "2026-11-06,1000,REF-4,x", "2026-11-07,2000,REF-5,y"].join("\n");
    const rows = parseStatementCsv(csv);
    expect(rows.map((r) => r.lineNo)).toEqual([1, 2]);
  });

  test("external id column is captured", () => {
    const rows = parseStatementCsv("2026-11-08,3000,REF-6,z,in,BANK-ID-9");
    expect(rows[0]!.externalId).toBe("BANK-ID-9");
  });
});

// ---------------------------------------------------------------------------
// Transparency privacy scanner (STAGE 5 §8–9 — publication permissions)
// ---------------------------------------------------------------------------
describe("transparency privacy scanner", () => {
  test("aggregate-only payload passes", () => {
    const scan = scanPrivacy({
      meta: { periodStart: "2026-01-01T00:00:00.000Z", periodEnd: "2026-03-20T00:00:00.000Z", generatedAt: "2026-11-09T00:00:00.000Z" },
      donations: { totalToman: 100000000, count: 42, recurringToman: 20000000, recurringCount: 8 },
      incomeExpense: { totalIncomeToman: 120000000, totalExpenseToman: 40000000, netToman: 80000000, restrictedFundsToman: 5000000 },
    });
    expect(scan.ok).toBe(true);
  });

  test("donor name key fails", () => {
    const scan = scanPrivacy({ donations: { donorName: "علی", totalToman: 100 } });
    expect(scan.ok).toBe(false);
    expect(scan.violations.some((v) => v.includes("donorName"))).toBe(true);
  });

  test("phone-like value fails", () => {
    const scan = scanPrivacy({ donations: { note: "تماس با 09121234567" } });
    expect(scan.ok).toBe(false);
  });

  test("mobile with separator fails", () => {
    const scan = scanPrivacy({ donations: { note: "تماس 0912 1234567" } });
    expect(scan.ok).toBe(false);
  });

  test("international +98 form fails", () => {
    const scan = scanPrivacy({ donations: { note: "call +989121234567" } });
    expect(scan.ok).toBe(false);
  });

  test("public campaign title with numeric artifact passes (no false positive)", () => {
    // Campaign titles are public by design; epoch-style numeric slugs from test
    // fixtures or year numbers («۱۴۰۵») are NOT phone numbers.
    const scan = scanPrivacy({
      campaigns: { topCampaigns: [{ titleFa: "کمپین آزمون 1794176204670", goalToman: 50_000_000 }] },
    });
    expect(scan.ok).toBe(true);
  });

  test("statements and auditReports sections pass the whitelist (STAGE 5 §8)", () => {
    const scan = scanPrivacy({
      statements: { totalIncomeToman: 1, totalExpenseToman: 2, totalAssetsToman: 3, totalLiabilitiesToman: 4, netAssetsToman: 5 },
      auditReports: { count: 1, reports: [{ titleFa: "گزارش حسابرسی سالانه", periodFa: "سال مالی ۱۴۰۴", url: "https://example.org/audit.pdf" }] },
    });
    expect(scan.ok).toBe(true);
  });

  test("bank-number/IBAN shape fails", () => {
    const scan = scanPrivacy({ expenses: { ref: "IR1201200000000011117714" } });
    expect(scan.ok).toBe(false);
  });

  test("long free text fails", () => {
    const scan = scanPrivacy({ expenses: { detail: "x".repeat(200) } });
    expect(scan.ok).toBe(false);
  });

  test("unknown top-level keys fail (schema whitelist)", () => {
    const scan = scanPrivacy({ secretLedgerDump: { rows: 10 } });
    expect(scan.ok).toBe(false);
  });

  test("bank account number field fails", () => {
    const scan = scanPrivacy({ expenses: { bankAccountMasked: "***7714" } });
    expect(scan.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Workflow maps
// ---------------------------------------------------------------------------
describe("stage 5 workflow maps", () => {
  test("disbursement lifecycle states are exactly the mandated set", () => {
    expect(DISBURSEMENT_STATUSES).toEqual(["pending_approval", "approved", "paid", "failed", "cancelled", "reversed"]);
  });

  test("paid is terminal (reversal is a new row, not a transition)", () => {
    expect(DISBURSEMENT_WORKFLOW.paid).toEqual([]);
    expect(DISBURSEMENT_WORKFLOW.pending_approval).toContain("approved");
    expect(DISBURSEMENT_WORKFLOW.approved).toContain("paid");
  });

  test("transparency pipeline is one-way and ordered", () => {
    expect(TRANSPARENCY_WORKFLOW.draft).toBe("validated");
    expect(TRANSPARENCY_WORKFLOW.validated).toBe("reviewed");
    expect(TRANSPARENCY_WORKFLOW.reviewed).toBe("approved");
    expect(TRANSPARENCY_WORKFLOW.approved).toBe("published");
    expect(TRANSPARENCY_WORKFLOW.published).toBe("archived");
    expect(TRANSPARENCY_STATUSES).toEqual(["draft", "validated", "reviewed", "approved", "published", "archived"]);
  });
});

// ---------------------------------------------------------------------------
// Validators + code generators + CoA constants
// ---------------------------------------------------------------------------
describe("stage 5 validators & codes", () => {
  test("account schema enforces numeric codes", () => {
    expect(accountCreateSchema.safeParse({ code: "abc", nameFa: "x", classification: "asset", normalSide: "debit", kind: "bank" }).success).toBe(false);
    expect(accountCreateSchema.safeParse({ code: "5210", nameFa: "x", classification: "expense", normalSide: "debit", kind: "expense_admin" }).success).toBe(true);
  });

  test("disbursement schema rejects fractional/zero amounts", () => {
    expect(disbursementCreateSchema.safeParse({ caseId: "c1", amountToman: 0 }).success).toBe(false);
    expect(disbursementCreateSchema.safeParse({ caseId: "c1", amountToman: 1500.5 }).success).toBe(false);
    expect(disbursementCreateSchema.safeParse({ caseId: "c1", amountToman: 1500 }).success).toBe(true);
  });

  test("code generators follow their prefixes", async () => {
    expect(await nextTxnNo()).toMatch(/^FTX-\d{4}-\d{5}$/);
    expect(await nextImportNo()).toMatch(/^BSI-\d{4}-\d{4}$/);
    expect(await nextDisbursementNo()).toMatch(/^DSB-\d{4}-\d{4}$/);
    expect(await nextSnapshotNo()).toMatch(/^TRS-\d{4}-\d{2}$/);
    expect(await nextFindingNo()).toMatch(/^AFD-\d{4}-\d{2}$/);
  });

  test("posting account constants point at the seeded CoA", () => {
    expect(ACC.CASH).toBe("1021");
    expect(ACC.RESTRICTED_CASES).toBe("2201");
    expect(ACC.PRODUCER_PAYABLE).toBe("2101");
    expect(ACC.SUPPORT_EXPENSE).toBe("5101");
    expect(ACC.DONATION_INCOME).toBe("4101");
    expect(ACC.SALES_REVENUE).toBe("4201");
  });
});
