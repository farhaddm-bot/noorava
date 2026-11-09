/**
 * Stage 3 unit tests — allocation math, campaign workflow, recurring date
 * math, gateway signatures, refund rules, restriction eligibility.
 */
import { describe, expect, test } from "bun:test";
import {
  CAMPAIGN_WORKFLOW, CAMPAIGN_STATUSES,
} from "@/modules/donations/campaigns.service";
import {
  nextChargeDate, FREQUENCIES, type Frequency,
} from "@/modules/donations/recurring.service";
import {
  canonicalCallbackString, signCallback, verifyCallbackSignature, SANDBOX_GATEWAY, redactCallbackPayload,
} from "@/modules/donations/gateway";
import { nextDonationNo, nextReceiptNo, nextCampaignNo, nextPlanNo, nextContractNo, nextSponsorCode, nextDonorCode, nextBatchNo } from "@/modules/codes";
import { NOTIFICATION_KINDS } from "@/modules/donations/notify.service";
import { donationIntentSchema, officeDonationSchema, allocationCreateSchema } from "@/modules/donations/validators";

describe("campaign workflow (D-018)", () => {
  test("all 8 owner statuses present", () => {
    expect([...CAMPAIGN_STATUSES]).toEqual([
      "draft", "pending_approval", "scheduled", "active", "paused", "completed", "cancelled", "archived",
    ]);
  });
  test("publish requires pending_approval; archive is terminal", () => {
    expect(CAMPAIGN_WORKFLOW.draft).toEqual(["pending_approval"]);
    expect(CAMPAIGN_WORKFLOW.pending_approval).toContain("scheduled");
    expect(CAMPAIGN_WORKFLOW.pending_approval).toContain("active");
    expect(CAMPAIGN_WORKFLOW.pending_approval).toContain("draft"); // reject path
    expect(CAMPAIGN_WORKFLOW.archived).toEqual([]);
    expect(CAMPAIGN_WORKFLOW.completed).toEqual(["archived"]);
  });
  test("cancelled campaigns can only archive", () => {
    expect(CAMPAIGN_WORKFLOW.cancelled).toEqual(["archived"]);
  });
});

describe("recurring date math", () => {
  test("frequencies catalog", () => {
    expect([...FREQUENCIES]).toEqual(["daily", "weekly", "monthly"]);
  });
  test("daily advances exactly one UTC day", () => {
    const from = new Date(Date.UTC(2026, 10, 9, 9, 0, 0));
    expect(nextChargeDate("daily", from).getTime()).toBe(from.getTime() + 86_400_000);
  });
  test("weekly lands on the configured weekday, strictly after", () => {
    const wed = new Date(Date.UTC(2026, 10, 11, 9, 0, 0)); // Wednesday (3)
    const next = nextChargeDate("weekly", wed, null, 5); // next Friday
    expect(next.getUTCDay()).toBe(5);
    expect(next.getTime()).toBeGreaterThan(wed.getTime());
    // same weekday → +7 days, not same instant
    const same = nextChargeDate("weekly", wed, null, 3);
    expect(same.getTime()).toBe(wed.getTime() + 7 * 86_400_000);
  });
  test("monthly anchors on configured day and clamps to month length", () => {
    const jan31 = new Date(Date.UTC(2026, 0, 31, 9, 0, 0));
    const next = nextChargeDate("monthly", jan31, 31);
    expect(next.getUTCMonth()).toBe(1); // February
    expect(next.getUTCDate()).toBe(28); // clamped (2026 not leap)
    expect(next.getTime()).toBeGreaterThan(jan31.getTime());
  });
  test("monthly from mid-month skips to next configured day", () => {
    const from = new Date(Date.UTC(2026, 10, 9, 9, 0, 0));
    const next = nextChargeDate("monthly" as Frequency, from, 15);
    expect(next.getUTCMonth()).toBe(10); // same month
    expect(next.getUTCDate()).toBe(15);
  });
});

describe("gateway signatures (D-017)", () => {
  const params = { authority: "sbx-abc", status: "success" as const, referenceNo: "SBX1", amount: 500_000, ts: 1_700_000_000_000 };
  test("valid signature verifies; tampered amount does not", () => {
    const sig = signCallback(params);
    expect(verifyCallbackSignature(params, sig)).toBe(true);
    expect(verifyCallbackSignature({ ...params, amount: 1 }, sig)).toBe(false);
    expect(verifyCallbackSignature(params, "00".repeat(32))).toBe(false);
    expect(verifyCallbackSignature(params, "")).toBe(false);
  });
  test("canonical string is deterministic and ordered", () => {
    expect(canonicalCallbackString(params)).toBe("sbx-abc|success|SBX1|500000|1700000000000");
  });
  test("gateway constant + payload redaction", () => {
    expect(SANDBOX_GATEWAY).toBe("nec_sandbox");
    const red = JSON.parse(redactCallbackPayload({ cardNumber: "6219-8610-1234", extra: "ok", cvv2: "123" }));
    expect(red.cardNumber).toBe("[redacted]");
    expect(red.cvv2).toBe("[redacted]");
    expect(red.extra).toBe("ok");
  });
});

describe("business code generators", () => {
  test("formats follow DATA_MODEL conventions", async () => {
    const dn = await nextDonationNo();
    expect(dn).toMatch(/^DN-\d{4}-\d{5}$/);
    expect(await nextReceiptNo()).toMatch(/^RC-\d{4}-\d{5}$/);
    expect(await nextCampaignNo()).toMatch(/^CAMP-\d{4}-\d{3}$/);
    expect(await nextPlanNo()).toMatch(/^RDP-\d{4}-\d{4}$/);
    expect(await nextContractNo()).toMatch(/^CTR-\d{4}-\d{4}$/);
    expect(await nextSponsorCode()).toMatch(/^SPO-\d{4}$/);
    expect(await nextDonorCode()).toMatch(/^DON-\d{5}$/);
    expect(await nextBatchNo()).toMatch(/^RCB-\d{4}-\d{4}$/);
  });
});

describe("notification kinds (Stage 3 §10)", () => {
  test("all mandated events exist", () => {
    for (const kind of [
      "donation_success", "donation_failed", "recurring_charge_failed",
      "campaign_progress", "campaign_completed", "case_funding_milestone", "sponsorship_milestone",
    ]) {
      expect(NOTIFICATION_KINDS).toContain(kind);
    }
  });
});

describe("validators", () => {
  test("intent: guest phone normalization + minimum amount", () => {
    const ok = donationIntentSchema.safeParse({ amountToman: "۵۰۰٬۰۰۰", type: "general", guest: { firstName: "علی", lastName: "رضایی", phone: "۰۹۱۲۳۴۵۶۷۸۹" } });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.amountToman).toBe(500000);
      expect(ok.data.guest?.phone).toBe("09123456789");
    }
    const low = donationIntentSchema.safeParse({ amountToman: 5_000, type: "general" });
    expect(low.success).toBe(false);
    const badType = donationIntentSchema.safeParse({ amountToman: 50_000, type: "corporate" });
    expect(badType.success).toBe(false);
  });
  test("office recording rejects gateway channels", () => {
    const g = officeDonationSchema.safeParse({ type: "general", channel: "online_gateway", amountToman: 100_000 });
    expect(g.success).toBe(false);
    const cash = officeDonationSchema.safeParse({ type: "general", channel: "cash", amountToman: 100_000 });
    expect(cash.success).toBe(true);
  });
  test("allocation payload requires positive integer amounts", () => {
    expect(allocationCreateSchema.safeParse({ donationId: "cmw00000000000000000000", targetType: "general_pool", amountToman: -5 }).success).toBe(false);
    expect(allocationCreateSchema.safeParse({ donationId: "cmw00000000000000000000", targetType: "program", amountToman: 5 }).success).toBe(true); // service-level gate rejects Stage 5
  });
});
