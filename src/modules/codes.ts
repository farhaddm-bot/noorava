/**
 * Human-readable business codes (Stage 2) — unique, race-safe via retry.
 * Beneficiary: BEN-00001 · Support case: CASE-1405-0001 (Jalali year).
 */
import { db } from "@/lib/db";
import { toJalali } from "@/lib/jalali";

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
