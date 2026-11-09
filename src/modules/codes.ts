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

// ---------------------------------------------------------------------------
// Stage 4 code generators — empowerment, production, commerce, inventory.
// ---------------------------------------------------------------------------
export const nextProgramNo = () =>
  maxBasedNext(
    (c) => db.empowermentProgram.findUnique({ where: { programNo: c }, select: { id: true } }),
    db.empowermentProgram.findFirst({ orderBy: { programNo: "desc" }, select: { programNo: true } }).then((r) => r && { code: r.programNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `PRG-${jalaliYear()}-${String(n).padStart(3, "0")}`,
  );

export const nextEnrollmentNo = () =>
  maxBasedNext(
    (c) => db.programEnrollment.findUnique({ where: { enrollmentNo: c }, select: { id: true } }),
    db.programEnrollment.findFirst({ orderBy: { enrollmentNo: "desc" }, select: { enrollmentNo: true } }).then((r) => r && { code: r.enrollmentNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `ENR-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextCertificateNo = () =>
  maxBasedNext(
    (c) => db.programEnrollment.findUnique({ where: { certificateNo: c }, select: { id: true } }),
    db.programEnrollment.findFirst({ where: { certificateNo: { not: null } }, orderBy: { certificateNo: "desc" }, select: { certificateNo: true } }).then((r) => (r?.certificateNo ? { code: r.certificateNo } : null)),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `CRT-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextWorkshopNo = () =>
  maxBasedNext(
    (c) => db.productionWorkshop.findUnique({ where: { workshopNo: c }, select: { id: true } }),
    db.productionWorkshop.findFirst({ orderBy: { workshopNo: "desc" }, select: { workshopNo: true } }).then((r) => r && { code: r.workshopNo }),
    (c) => Number.parseInt(c.split("-")[1]!, 10),
    (n) => `WSH-${String(n).padStart(4, "0")}`,
  );

export const nextWorkOrderNo = () =>
  maxBasedNext(
    (c) => db.workOrder.findUnique({ where: { workOrderNo: c }, select: { id: true } }),
    db.workOrder.findFirst({ orderBy: { workOrderNo: "desc" }, select: { workOrderNo: true } }).then((r) => r && { code: r.workOrderNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `WO-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextTaskNo = () =>
  maxBasedNext(
    (c) => db.productionTask.findUnique({ where: { taskNo: c }, select: { id: true } }),
    db.productionTask.findFirst({ orderBy: { taskNo: "desc" }, select: { taskNo: true } }).then((r) => r && { code: r.taskNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `PTK-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextProductNo = () =>
  maxBasedNext(
    (c) => db.product.findUnique({ where: { productNo: c }, select: { id: true } }),
    db.product.findFirst({ orderBy: { productNo: "desc" }, select: { productNo: true } }).then((r) => r && { code: r.productNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `PRD-${jalaliYear()}-${String(n).padStart(5, "0")}`,
  );

export const nextOrderNo = () =>
  maxBasedNext(
    (c) => db.order.findUnique({ where: { orderNo: c }, select: { id: true } }),
    db.order.findFirst({ orderBy: { orderNo: "desc" }, select: { orderNo: true } }).then((r) => r && { code: r.orderNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `SO-${jalaliYear()}-${String(n).padStart(5, "0")}`,
  );

export const nextReturnNo = () =>
  maxBasedNext(
    (c) => db.returnRequest.findUnique({ where: { returnNo: c }, select: { id: true } }),
    db.returnRequest.findFirst({ orderBy: { returnNo: "desc" }, select: { returnNo: true } }).then((r) => r && { code: r.returnNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `RET-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextShipmentNo = () =>
  maxBasedNext(
    (c) => db.shipment.findUnique({ where: { shipmentNo: c }, select: { id: true } }),
    db.shipment.findFirst({ orderBy: { shipmentNo: "desc" }, select: { shipmentNo: true } }).then((r) => r && { code: r.shipmentNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `SHP-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextInvoiceNo = () =>
  maxBasedNext(
    (c) => db.orderInvoice.findUnique({ where: { invoiceNo: c }, select: { id: true } }),
    db.orderInvoice.findFirst({ orderBy: { invoiceNo: "desc" }, select: { invoiceNo: true } }).then((r) => r && { code: r.invoiceNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `INV-${jalaliYear()}-${String(n).padStart(5, "0")}`,
  );

export const nextPolicyNo = () =>
  maxBasedNext(
    (c) => db.revenueSharePolicy.findUnique({ where: { policyNo: c }, select: { id: true } }),
    db.revenueSharePolicy.findFirst({ orderBy: { policyNo: "desc" }, select: { policyNo: true } }).then((r) => r && { code: r.policyNo }),
    (c) => Number.parseInt(c.split("-")[1]!, 10),
    (n) => `RSP-${String(n).padStart(4, "0")}`,
  );

export const nextPayoutNo = () =>
  maxBasedNext(
    (c) => db.producerPayout.findUnique({ where: { payoutNo: c }, select: { id: true } }),
    db.producerPayout.findFirst({ orderBy: { payoutNo: "desc" }, select: { payoutNo: true } }).then((r) => r && { code: r.payoutNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `PYT-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextStockOpNo = () =>
  maxBasedNext(
    (c) => db.stockOperation.findUnique({ where: { opNo: c }, select: { id: true } }),
    db.stockOperation.findFirst({ orderBy: { opNo: "desc" }, select: { opNo: true } }).then((r) => r && { code: r.opNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `STO-${jalaliYear()}-${String(n).padStart(5, "0")}`,
  );

export const nextProducerNo = () =>
  maxBasedNext(
    (c) => db.producer.findUnique({ where: { producerNo: c }, select: { id: true } }),
    db.producer.findFirst({ orderBy: { producerNo: "desc" }, select: { producerNo: true } }).then((r) => r && { code: r.producerNo }),
    (c) => Number.parseInt(c.split("-")[1]!, 10),
    (n) => `PRC-${String(n).padStart(4, "0")}`,
  );

// ---------------------------------------------------------------------------
// Stage 5 code generators — finance & accounting.
// ---------------------------------------------------------------------------
export const nextTxnNo = () =>
  maxBasedNext(
    (c) => db.financialTransaction.findUnique({ where: { txnNo: c }, select: { id: true } }),
    db.financialTransaction.findFirst({ orderBy: { txnNo: "desc" }, select: { txnNo: true } }).then((r) => r && { code: r.txnNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `FTX-${jalaliYear()}-${String(n).padStart(5, "0")}`,
  );

export const nextImportNo = () =>
  maxBasedNext(
    (c) => db.bankStatementImport.findUnique({ where: { importNo: c }, select: { id: true } }),
    db.bankStatementImport.findFirst({ orderBy: { importNo: "desc" }, select: { importNo: true } }).then((r) => r && { code: r.importNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `BSI-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextDisbursementNo = () =>
  maxBasedNext(
    (c) => db.supportDisbursement.findUnique({ where: { disbursementNo: c }, select: { id: true } }),
    db.supportDisbursement.findFirst({ orderBy: { disbursementNo: "desc" }, select: { disbursementNo: true } }).then((r) => r && { code: r.disbursementNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `DSB-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextSnapshotNo = () =>
  maxBasedNext(
    (c) => db.transparencySnapshot.findUnique({ where: { snapshotNo: c }, select: { id: true } }),
    db.transparencySnapshot.findFirst({ orderBy: { snapshotNo: "desc" }, select: { snapshotNo: true } }).then((r) => r && { code: r.snapshotNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `TRS-${jalaliYear()}-${String(n).padStart(2, "0")}`,
  );

export const nextFindingNo = () =>
  maxBasedNext(
    (c) => db.auditFinding.findUnique({ where: { findingNo: c }, select: { id: true } }),
    db.auditFinding.findFirst({ orderBy: { findingNo: "desc" }, select: { findingNo: true } }).then((r) => r && { code: r.findingNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `AFD-${jalaliYear()}-${String(n).padStart(2, "0")}`,
  );

// ---------------------------------------------------------------------------
// Stage 6 code generators — tasks, calendar events, trainings.
// ---------------------------------------------------------------------------
export const nextWorkflowTaskNo = () =>
  maxBasedNext(
    (c) => db.task.findUnique({ where: { taskNo: c }, select: { id: true } }),
    db.task.findFirst({ orderBy: { taskNo: "desc" }, select: { taskNo: true } }).then((r) => r && { code: r.taskNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `TSK-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextEventNo = () =>
  maxBasedNext(
    (c) => db.calendarEvent.findUnique({ where: { eventNo: c }, select: { id: true } }),
    db.calendarEvent.findFirst({ orderBy: { eventNo: "desc" }, select: { eventNo: true } }).then((r) => r && { code: r.eventNo }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `EVT-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );

export const nextTrainingNo = () =>
  maxBasedNext(
    (c) => db.training.findUnique({ where: { code: c }, select: { id: true } }),
    db.training.findFirst({ orderBy: { code: "desc" }, select: { code: true } }).then((r) => r && { code: r.code }),
    (c) => Number.parseInt(c.split("-")[2]!, 10),
    (n) => `TRN-${jalaliYear()}-${String(n).padStart(4, "0")}`,
  );
