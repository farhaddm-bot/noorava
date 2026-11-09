/**
 * Stage 2 unit tests — duplicate scoring, workflow maps, P3 masking.
 */
import { describe, expect, test } from "bun:test";
import {
  scoreCandidate, normalizePersianName, similarity, getDuplicateRules,
  type DuplicateRulesConfig,
} from "@/modules/people/duplicates";
import { db } from "@/lib/db";
import { CASE_WORKFLOW, CASE_TRANSITION_PERMISSION, caseStatusFa, casePriorityFa } from "@/modules/cases/cases.service";
import { BENEFICIARY_TRANSITIONS } from "@/modules/beneficiaries/beneficiaries.service";
import { maskBeneficiary, maskPersonNationalId, BENEFICIARY_P3_FIELDS } from "@/lib/sensitive";

describe("Persian normalization", () => {
  test("unifies yeh/kaf/hamza and ZWNJ", () => {
    expect(normalizePersianName("محمد‌‌ي كاظمی")).toBe(normalizePersianName("محمد ی کاظمی"));
    expect(normalizePersianName("علي")).toBe(normalizePersianName("علی"));
    // hamza forms unify by design (matching-grade normalization)
    expect(normalizePersianName("آمر")).toBe(normalizePersianName("امر"));
  });
  test("similarity bounds", () => {
    expect(similarity("رضا کریمی", "رضا کریمی")).toBe(1);
    expect(similarity("رضا کریمی", "رضا کریمیان")).toBeGreaterThan(0.7); // near-miss: below 0.85 fuzzy cutoff
    expect(similarity("حسینی", "حسینی")).toBe(1);
    expect(similarity("رضا کریمی", "زهرا نوری")).toBeLessThan(0.6);
  });
});

describe("duplicate scoring (configurable rules)", () => {
  const cfg: DuplicateRulesConfig = {
    threshold: 0.75,
    rules: [
      { field: "nationalId", method: "exact", weight: 1.0, enabled: true },
      { field: "phone", method: "exact", weight: 0.7, enabled: true },
      { field: "email", method: "exact", weight: 0.7, enabled: true },
      { field: "fullName", method: "fuzzy", weight: 0.6, enabled: true },
    ],
  };
  const subject = { firstName: "فاطمه", lastName: "حسینی", nationalId: "1234567890", phone: "09351111111", email: null };

  test("exact nationalId -> strong match", () => {
    const m = scoreCandidate(subject, { id: "x", firstName: "دیگر", lastName: "کسی", nationalId: "1234567890", phone: null, email: null }, cfg);
    expect(m).not.toBeNull();
    expect(m!.score).toBeGreaterThanOrEqual(0.75);
    expect(m!.matchedRules.some((r) => r.field === "nationalId")).toBe(true);
  });
  test("fuzzy name alone is NOT a duplicate", () => {
    const m = scoreCandidate(subject, { id: "y", firstName: "فاطمه", lastName: "حسینی", nationalId: null, phone: "09999999999", email: null }, cfg);
    // fuzzy 0.6 < threshold 0.75 → no match without a strong identifier
    expect(m).toBeNull();
  });
  test("phone + fuzzy name -> match", () => {
    const m = scoreCandidate(subject, { id: "z", firstName: "فاطمه", lastName: "حسینی", nationalId: null, phone: "09351111111", email: null }, cfg);
    expect(m).not.toBeNull();
    expect(m!.score).toBeGreaterThanOrEqual(0.75);
  });
  test("no shared identifiers -> null", () => {
    expect(
      scoreCandidate(subject, { id: "w", firstName: "احمد", lastName: "مرادی", nationalId: "9999999999", phone: "09352222222", email: null }, cfg),
    ).toBeNull();
  });
  test("rules are configurable from SystemSetting", async () => {
    const live = await getDuplicateRules();
    expect(live.threshold).toBeGreaterThan(0);
    expect(live.rules.length).toBeGreaterThanOrEqual(3);
  });
});

describe("case workflow map (§7)", () => {
  test("happy path chain is connected", () => {
    const path = ["registered", "initial_review", "social_assessment", "document_verification", "financial_evaluation", "awaiting_approval", "approved", "funding", "in_delivery", "follow_up", "closed"];
    for (let i = 0; i < path.length - 1; i++) {
      expect(CASE_WORKFLOW[path[i]!]).toContain(path[i + 1]!);
    }
  });
  test("reject/return/suspend/reopen exist", () => {
    expect(CASE_WORKFLOW.registered).toContain("rejected");
    expect(CASE_WORKFLOW.awaiting_approval).toContain("returned");
    expect(CASE_WORKFLOW.approved).toContain("suspended");
    expect(CASE_WORKFLOW.suspended).toContain("follow_up"); // resume
    expect(CASE_WORKFLOW.closed).toContain("follow_up"); // reopen
    expect(CASE_WORKFLOW.rejected).toContain("registered"); // reopen
  });
  test("approval transitions require case.approve", () => {
    expect(CASE_TRANSITION_PERMISSION.approved).toBe("case.approve");
    expect(CASE_TRANSITION_PERMISSION.rejected).toBe("case.approve");
    expect(CASE_TRANSITION_PERMISSION.closed).toBe("case.close");
  });
  test("Persian labels exist", () => {
    expect(caseStatusFa("social_assessment")).toContain("ارزیابی");
    expect(casePriorityFa("urgent")).toBe("فوری");
  });
});

describe("beneficiary lifecycle map (§5)", () => {
  test("full path with authorization", () => {
    expect(Object.keys(BENEFICIARY_TRANSITIONS.registered)).toContain("pending_verification");
    expect(Object.keys(BENEFICIARY_TRANSITIONS.pending_verification)).toContain("approved");
    expect(Object.keys(BENEFICIARY_TRANSITIONS.approved)).toContain("active");
    expect(Object.keys(BENEFICIARY_TRANSITIONS.active)).toContain("suspended");
    expect(Object.keys(BENEFICIARY_TRANSITIONS.closed)).toContain("active"); // reopen
    // approve-class transitions need beneficiary.approve
    expect(BENEFICIARY_TRANSITIONS.registered.pending_verification).toBe("beneficiary.approve");
    expect(BENEFICIARY_TRANSITIONS.active.closed).toBe("beneficiary.archive");
    // suspend is a worker-level edit
    expect(BENEFICIARY_TRANSITIONS.active.suspended).toBe("beneficiary.update");
  });
});

describe("P3 masking (field-level permissions)", () => {
  test("beneficiary P3 fields are stripped without permission", () => {
    const raw = { id: "b1", healthStatus: "محرمانه", healthNotes: "یادداشت", socialCircumstances: "x", economicCircumstances: "y", needsSummary: "z", title: "t" };
    const masked = maskBeneficiary(raw, false);
    expect(masked.sensitiveMasked).toBe(true);
    for (const f of BENEFICIARY_P3_FIELDS) expect(masked[f]).toBeNull();
    expect(masked.title).toBe("t");
  });
  test("with permission values stay", () => {
    const raw = { healthStatus: "محرمانه", title: "t" };
    const unmasked = maskBeneficiary(raw, true);
    expect(unmasked.sensitiveMasked).toBe(false);
    expect(unmasked.healthStatus).toBe("محرمانه");
  });
  test("person nationalId masked independently", () => {
    expect(maskPersonNationalId({ nationalId: "123", phone: "x" }, false).nationalId).toBeNull();
    expect(maskPersonNationalId({ nationalId: "123", phone: "x" }, true).nationalId).toBe("123");
  });
});

describe("db connectivity (stage 2 schema)", () => {
  test("lookup families seeded", async () => {
    const cats = await db.lookupValue.findMany({ where: { family: "case_category" } });
    expect(cats.length).toBeGreaterThanOrEqual(9);
  });
  test("approval threshold setting exists", async () => {
    const row = await db.systemSetting.findUnique({ where: { key: "cases.approval_threshold_toman" } });
    expect(row).not.toBeNull();
    expect(Number(JSON.parse(row!.valueJson))).toBeGreaterThan(0);
  });
});
