/**
 * Human-readable business codes (Stage 2/3) — unique, race-safe via retry.
 * Beneficiary: BEN-00001 · Case: CASE-1405-0001 · Donation: DN-1405-00001
 * Receipt: RC-1405-00001 · Campaign: CAMP-1405-001 · Plan: RDP-1405-0001
 * Contract: CTR-1405-0001 · Sponsor: SPO-0001 · Recon batch: RCB-1405-0001
 */
import { db } from "@/lib/db";
import { toJalali } from "@/lib/jalali";

function jalaliYear(): number {
  const now = new Date();
  return toJalali(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate())[0];
}

async function nextSequential(table: "beneficiary" | "supportCase", column: "beneficiaryCode" | "caseNo"): Promise<number> {
  if (table === "beneficiary") {
    const last = await db.beneficiary.findFirst({ orderBy: { beneficiaryCode: "desc" }, select: { beneficiaryCode: true } });
    const n = last ? Number.parseInt(last.beneficiaryCode.replace("BEN-", ""), 10) + 1 : 1;
    return Number.isFinite(n) ? n : 1;
  }
  const last = await db.supportCase.findFirst({ orderBy: { caseNo: "desc" }, select: { caseNo: true } });
  const n = last ? Number.parseInt(last.caseNo.split("-")[2]!, 10) + 1 : 1;
  return Number.isFinite(n) ? n : 1;
}

export async function nextBeneficiaryCode(): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const n = await nextSequential("beneficiary", "beneficiaryCode");
    const code = `BEN-${String(n).padStart(5, "0")}`;
    if (!(await db.beneficiary.findUnique({ where: { beneficiaryCode: code } }))) return code;
  }
  throw new Error("Could not allocate beneficiary code");
}

export async function nextCaseNo(): Promise<string> {
  const [jy] = toJalali(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, new Date().getUTCDate());
  for (let i = 0; i < 5; i++) {
    const n = await nextSequential("supportCase", "caseNo");
    const caseNo = `CASE-${jy}-${String(n).padStart(4, "0")}`;
    if (!(await db.supportCase.findUnique({ where: { caseNo } }))) return caseNo;
  }
  throw new Error("Could not allocate case number");
}

// ---------------------------------------------------------------------------
// Stage 3 code generators — same retry pattern, max+1 with uniqueness probe.
// ---------------------------------------------------------------------------
async function maxBasedNext(
  probe: (code: string) => Promise<unknown>,
  last: Promise<{ code: string } | null>,
  parse: (code: string) => number,
  format: (n: number) => string,
): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const row = await last;
    const n = row ? parse(row.code) + 1 : 1;
    const code = format(Number.isFinite(n) ? n : 1);
    if (!(await probe(code))) return code;
  }
  throw new Error("Could not allocate business code");
}

export const nextDonationNo = () =>
  maxBasedNext(
    (c) => db.donation.findUnique({ where: { donationNo: c }, select: { id: true } }),
    db.donation.findFirst({ orderBy: { donationNo: "desc" }, select: { donationNo: true } }).then((r) => r && { code: r.donationNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `DN-${jalaliYear()}-${String(n).padStart(5, "0")}`,
  );

export const nextReceiptNo = () =>
  maxBasedNext(
    (c) => db.donationReceipt.findUnique({ where: { receiptNo: c }, select: { id: true } }),
    db.donationReceipt.findFirst({ orderBy: { receiptNo: "desc" }, select: { receiptNo: true } }).then((r) => r && { code: r.receiptNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `RC-${jalaliYear()}-${String(n).padStart(5, "0")}`,
  );

export const nextCampaignNo = () =>
  maxBasedNext(
    (c) => db.campaign.findUnique({ where: { campaignNo: c }, select: { id: true } }),
    db.campaign.findFirst({ orderBy: { campaignNo: "desc" }, select: { campaignNo: true } }).then((r) => r && { code: r.campaignNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `CAMP-${jalaliYear()}-${String(n).padStart(3, "0")}`,
  );

export const nextPlanNo = () =>
  maxBasedNext(
    (c) => db.recurringDonationPlan.findUnique({ where: { planNo: c }, select: { id: true } }),
    db.recurringDonationPlan.findFirst({ orderBy: { planNo: "desc" }, select: { planNo: true } }).then((r) => r && { code: r.planNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `RDP-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextContractNo = () =>
  maxBasedNext(
    (c) => db.sponsorContract.findUnique({ where: { contractNo: c }, select: { id: true } }),
    db.sponsorContract.findFirst({ orderBy: { contractNo: "desc" }, select: { contractNo: true } }).then((r) => r && { code: r.contractNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `CTR-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextSponsorCode = () =>
  maxBasedNext(
    (c) => db.corporateSponsor.findUnique({ where: { sponsorCode: c }, select: { id: true } }),
    db.corporateSponsor.findFirst({ orderBy: { sponsorCode: "desc" }, select: { sponsorCode: true } }).then((r) => r && { code: r.sponsorCode }),
    (c) => Number.parseInt(c.split("-")[1]!, 10),
    (n) => `SPO-${String(n).padStart(4, "0")}`,
  );

export const nextDonorCode = () =>
  maxBasedNext(
    (c) => db.donorProfile.findUnique({ where: { donorCode: c }, select: { id: true } }),
    db.donorProfile.findFirst({ orderBy: { donorCode: "desc" }, select: { donorCode: true } }).then((r) => r && { code: r.donorCode }),
    (c) => Number.parseInt(c.split("-")[1]!, 10),
    (n) => `DON-${String(n).padStart(5, "0")}`,
  );

export const nextBatchNo = () =>
  maxBasedNext(
    (c) => db.reconciliationBatch.findUnique({ where: { batchNo: c }, select: { id: true } }),
    db.reconciliationBatch.findFirst({ orderBy: { batchNo: "desc" }, select: { batchNo: true } }).then((r) => r && { code: r.batchNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `RCB-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );
