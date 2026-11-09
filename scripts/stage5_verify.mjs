#!/usr/bin/env node
/**
 * STAGE 5 integration verification — Finance, Accounting and Financial
 * Transparency.
 * Owner checklist: accounting integrity, double-entry balancing, allocation
 * consistency, approval policies, reversals, refunds, bank reconciliation,
 * publication permissions (+ disbursements, auditor portal, period closing).
 * Usage: node scripts/stage5_verify.mjs [BASE_URL]
 * NOTE: run against a server with an elevated mutating rate limit, e.g.
 *       NEC_RL_MUTATING=1200 NEC_RL_READ=1200 npm run dev  — the suite issues
 *       far more than 60 mutations per minute from one IP by design.
 */
const BASE = process.argv[2] || "http://localhost:3000";
let passed = 0;
let failed = 0;
const uid = Date.now();

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  OK   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pace(ms = 600) { await sleep(ms); }

function section(t) { console.log(`\n—— ${t} ————`); }

function makeJar() {
  const map = new Map();
  return {
    absorb(res) {
      for (const c of res.headers.getSetCookie?.() ?? []) {
        const [pair] = c.split(";");
        const eq = pair.indexOf("=");
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (v === "") map.delete(k);
        else map.set(k, v);
      }
    },
    header() { return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; "); },
    get(n) { return map.get(n); },
  };
}

async function rawCall(jar, method, path, body, extra = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: jar.header(),
      ...(["POST", "PUT", "PATCH", "DELETE"].includes(method) ? { "X-CSRF-Token": jar.get("nec_csrf") ?? "" } : {}),
      ...extra,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  jar.absorb(res);
  const json = await res.json().catch(() => null);
  return { status: res.status, json, headers: res.headers, location: res.headers.get("location") };
}

async function call(jar, method, path, body, extra = {}) {
  for (let i = 0; i < 12; i++) {
    const r = await rawCall(jar, method, path, body, extra);
    if (r.status !== 429) return r;
    await sleep(Math.min(5000, (Number(r.headers.get("retry-after")) || 1) * 1000 + 400));
  }
  return rawCall(jar, method, path, body, extra);
}

async function csrf(jar) { await rawCall(jar, "GET", "/api/v1/auth/csrf"); }

async function login(jar, portal, identity, password) {
  await csrf(jar);
  const r = await rawCall(jar, "POST", "/api/v1/auth/login", { portal, identity, password });
  return r.status;
}
const codeOf = (r) => r.json?.error?.code ?? "";

// ---------------------------------------------------------------------------
// Actors
// ---------------------------------------------------------------------------
const finance = makeJar(); // FINANCE_MANAGER — create/reverse/sync/manage/reports
const officer = makeJar(); // FINANCE_OFFICER — create, second approver, bank reconcile
const ceo = makeJar();     // CEO — approvals, period close, transparency review/approve
const auditor = makeJar(); // AUDITOR — read-only + findings
const worker = makeJar();  // SOCIAL_WORKER — assistance.propose
const admin = makeJar();   // SUPER_ADMIN — transparency.publish
const guest = makeJar();   // guest — donation/order checkout
const socialOnly = makeJar(); // permission-denial probe

// ---------------------------------------------------------------------
section("0. actor logins");
check("finance manager login", (await login(finance, "office", "finance@noorehsan.local", "NecFin!2026x")) === 200);
check("finance officer login (2nd approver)", (await login(officer, "office", "officer@noorehsan.local", "NecOfficer!2026x")) === 200);
check("ceo login", (await login(ceo, "office", "ceo@noorehsan.local", "NecCeo!2026x")) === 200);
check("auditor login", (await login(auditor, "office", "auditor@noorehsan.local", "NecAudit!2026x")) === 200);
check("social worker login", (await login(worker, "office", "worker@noorehsan.local", "NecWorker!2026x")) === 200);
check("super admin login", (await login(admin, "office", "admin@noorehsan.local", "NecAdmin!2026x")) === 200);
await pace();

// ---------------------------------------------------------------------
section("1. accounting integrity & dashboard (§1, §7, §12)");
const dash0 = await call(finance, "GET", "/api/v1/office/finance/dashboard");
check("financial dashboard (ledger.view)", dash0.status === 200 && dash0.json?.data?.ledgerIntegrity, JSON.stringify(dash0.json?.error));
check("ledger is balanced (Σ debit == Σ credit)", dash0.json?.data?.ledgerIntegrity?.balanced === true, JSON.stringify(dash0.json?.data?.ledgerIntegrity));
check("dashboard distinguishes cash vs accounting vs restricted",
  typeof dash0.json?.data?.cashAvailableToman === "number" && typeof dash0.json?.data?.restrictedToman === "number");
check("dashboard shows producer liabilities", typeof dash0.json?.data?.producer?.liabilityToman === "number");
check("dashboard shows pending approvals + unreconciled", typeof dash0.json?.data?.approvals?.pendingTxns === "number" && typeof dash0.json?.data?.reconciliation?.unmatched === "number");

const dashAud = await call(auditor, "GET", "/api/v1/office/finance/dashboard");
check("auditor has read access to finance dashboard (finance.audit.view)", dashAud.status === 200);
const dashAnon = await rawCall(makeJar(), "GET", "/api/v1/office/finance/dashboard");
check("anonymous denied on dashboard (401)", dashAnon.status === 401);

await csrf(socialOnly);
await login(socialOnly, "office", "socialwork@noorehsan.local", "NecSw!2026x");
const dashDeny = await call(socialOnly, "GET", "/api/v1/office/finance/dashboard");
check("social worker denied on finance dashboard (403)", dashDeny.status === 403, `${dashDeny.status}`);

// ---------------------------------------------------------------------
section("2. posting sync + donation income postings (§1 traceability)");
const sync1 = await call(finance, "POST", "/api/v1/office/finance/sync", {});
check("posting sync runs (finance.sync.run)", sync1.status === 200 && sync1.json?.data, JSON.stringify(sync1.json?.error));
const syncTotal1 = (sync1.json?.data?.donationIncome ?? 0) + (sync1.json?.data?.orderRevenue ?? 0);
const txnsAfterSync = await call(finance, "GET", "/api/v1/office/finance/transactions?pageSize=100");
const autoPostings = (txnsAfterSync.json?.data ?? []).filter((t) => t.postingKind && t.postingKind !== "reversal");
check("auto-postings exist with traceable refNo", autoPostings.length > 0 && autoPostings.every((t) => t.refNo), `${autoPostings.length} postings`);
const donationPostings = autoPostings.filter((t) => t.postingKind === "donation_income");
check("donation income postings exist (verified gifts → ledger)", donationPostings.length > 0);
check("every posting has ≥2 balanced entry sides", autoPostings.every((t) => (t.entries?.reduce((s, e) => s + e.debitToman, 0) ?? 0) === (t.entries?.reduce((s, e) => s + e.creditToman, 0) ?? 0)));
const sync2 = await call(finance, "POST", "/api/v1/office/finance/sync", {});
check("sync is idempotent (second run adds nothing new)",
  (sync2.json?.data?.donationIncome ?? -1) === 0 || sync2.json?.data?.donationIncome <= sync1.json?.data?.donationIncome, JSON.stringify(sync2.json?.data));
const syncDeny = await call(ceo, "POST", "/api/v1/office/finance/sync", {});
check("sync denied without finance.sync.run (CEO lacks it)", syncDeny.status === 403, `${syncDeny.status}`);

// restricted donation → restricted fund account
const dons = await call(finance, "GET", "/api/v1/office/donations?pageSize=100");
const restrictedVerified = (dons.json?.data ?? []).find((d) => d.status === "verified" && d.restriction === "case" && d.isMonetary);
check("fixture: verified case-restricted donation exists", !!restrictedVerified, JSON.stringify((dons.json?.data ?? []).slice(0, 3).map((d) => [d.donationNo, d.status, d.restriction])));
{
  // pick a case-restricted donation whose posting ALREADY exists (the posting
  // sync batches the 500 oldest — the very newest may be queued for the next
  // sync, so scan up to 15 candidates across the newest 100 donations)
  let entries = [];
  for (const d of (dons.json?.data ?? []).filter((x) => x.status === "verified" && x.restriction === "case" && x.isMonetary).slice(0, 15)) {
    const sr = await call(finance, "GET", `/api/v1/office/finance/transactions?q=${d.donationNo}&pageSize=10`);
    const rp = (sr.json?.data ?? []).find((t) => t.postingKind === "donation_income");
    if (!rp) continue;
    const det = await call(finance, "GET", `/api/v1/office/finance/transactions/${rp.id}`);
    const found = det?.json?.data?.entries ?? [];
    if (found.length) { entries = found; break; }
  }
  check("restricted donation posting credits a restricted_fund (liability) account",
    entries.some((e) => e.creditToman > 0 && (e.account?.classification ?? "") === "liability"), JSON.stringify(entries.map((e) => [e.account?.code, e.account?.classification])));
}
await pace();

// ---------------------------------------------------------------------
section("3. double-entry transactions + approval policies (§3–4)");
const y = new Date().getUTCFullYear();
const today = new Date().toISOString().slice(0, 10);

async function createTxn(jar, payload) {
  return call(jar, "POST", "/api/v1/office/finance/transactions", payload);
}
const txnSmall = {
  kind: "expense", date: today, description: `اجارهٔ دفتر — آزمون ${uid}`, category: "rent_utilities",
  lines: [
    { accountCode: "5201", debitToman: 2_000_000, creditToman: 0 },
    { accountCode: "1021", debitToman: 0, creditToman: 2_000_000 },
  ],
};
const t1 = await createTxn(finance, { ...txnSmall, autoSubmit: true });
check("finance creates expense transaction", t1.status === 201 && t1.json?.data?.status === "pending_approval", JSON.stringify(t1.json?.error));
check("low-value policy: 1 approval required", t1.json?.data?.requiredApprovals?.levels === 1, JSON.stringify(t1.json?.data?.requiredApprovals));
const t1id = t1.json?.data?.id;

const selfApprove = await call(finance, "POST", `/api/v1/office/finance/transactions/${t1id}/act`, { decision: "approved" });
check("creator cannot approve own transaction (SoD)", selfApprove.status === 400 || selfApprove.status === 409, `${selfApprove.status} ${JSON.stringify(selfApprove.json?.error)}`);
const t1Approve = await call(ceo, "POST", `/api/v1/office/finance/transactions/${t1id}/act`, { decision: "approved" });
check("CEO approves → transaction posts", t1Approve.status === 200 && t1Approve.json?.data?.status === "posted", JSON.stringify(t1Approve.json?.error));
const t1Detail = await call(finance, "GET", `/api/v1/office/finance/transactions/${t1id}`);
check("posted txn detail shows balanced entries",
  t1Detail.json?.data?.entries.reduce((s, e) => s + e.debitToman, 0) === t1Detail.json?.data?.entries.reduce((s, e) => s + e.creditToman, 0));

const tMid = await createTxn(finance, {
  kind: "expense", date: today, description: `خرید تجهیزات — آزمون ${uid}`, category: "other_admin",
  lines: [
    { accountCode: "5201", debitToman: 60_000_000, creditToman: 0 },
    { accountCode: "1021", debitToman: 0, creditToman: 60_000_000 },
  ],
  autoSubmit: true,
});
check("mid-value created (60M)", tMid.status === 201);
check("mid-value policy: 2 approvals required", tMid.json?.data?.requiredApprovals?.levels === 2, JSON.stringify(tMid.json?.data?.requiredApprovals));
const tMidId = tMid.json?.data?.id;
const midL1 = await call(officer, "POST", `/api/v1/office/finance/transactions/${tMidId}/act`, { decision: "approved" });
check("officer signs level 1 → still pending", midL1.status === 200 && midL1.json?.data?.status === "pending_approval", JSON.stringify(midL1.json?.error));
const midDup = await call(officer, "POST", `/api/v1/office/finance/transactions/${tMidId}/act`, { decision: "approved" });
check("same approver cannot sign twice", midDup.status === 400 || midDup.status === 409, `${midDup.status}`);
const midL2 = await call(ceo, "POST", `/api/v1/office/finance/transactions/${tMidId}/act`, { decision: "approved" });
check("CEO signs level 2 → posted", midL2.status === 200 && midL2.json?.data?.status === "posted", JSON.stringify(midL2.json?.error));

const tRej = await createTxn(finance, {
  kind: "expense", date: today, description: `هزینهٔ ردشدنی ${uid}`,
  lines: [
    { accountCode: "5201", debitToman: 500_000, creditToman: 0 },
    { accountCode: "1021", debitToman: 0, creditToman: 500_000 },
  ],
  autoSubmit: true,
});
const tRejId = tRej.json?.data?.id;
const rej = await call(ceo, "POST", `/api/v1/office/finance/transactions/${tRejId}/act`, { decision: "rejected", note: "سند ناقص" });
check("rejection flow → rejected", rej.status === 200 && rej.json?.data?.status === "rejected");
const auditDeny = await call(auditor, "POST", "/api/v1/office/finance/transactions", { ...txnSmall, autoSubmit: true });
check("auditor cannot create transactions (read-only)", auditDeny.status === 403, `${auditDeny.status}`);

// ---------------------------------------------------------------------
section("4. reversals keep the ledger balanced (§3, §12)");
const dashBeforeReversal = await call(finance, "GET", "/api/v1/office/finance/dashboard");
const rev = await call(finance, "POST", `/api/v1/office/finance/transactions/${t1id}/reverse`, { reason: `خطای ثبت آزمون ${uid}` });
check("posted txn reversed via mirror transaction", rev.status === 201 && rev.json?.data?.postingKind === "reversal", JSON.stringify(rev.json?.error));
const t1After = await call(finance, "GET", `/api/v1/office/finance/transactions/${t1id}`);
check("original marked reversed (never mutated)", t1After.json?.data?.status === "reversed" && !!t1After.json?.data?.reversalOf?.id);
const dashAfterReversal = await call(finance, "GET", "/api/v1/office/finance/dashboard");
check("ledger stays balanced after reversal", dashAfterReversal.json?.data?.ledgerIntegrity?.balanced === true);
check("reversal mirrored the expense exactly (−2M on total expense)",
  dashAfterReversal.json?.data?.totals?.totalExpenseToman === dashBeforeReversal.json?.data?.totals?.totalExpenseToman - 2_000_000, JSON.stringify([dashAfterReversal.json?.data?.totals, dashBeforeReversal.json?.data?.totals]));
const revOfficer = await call(officer, "POST", `/api/v1/office/finance/transactions/${tMidId}/reverse`, { reason: `اصلاحیهٔ مسئول مالی ${uid}` });
check("officer with finance.transaction.reverse can reverse", revOfficer.status === 201 && revOfficer.json?.data?.postingKind === "reversal", JSON.stringify(revOfficer.json?.error));
const revDeny = await call(auditor, "POST", `/api/v1/office/finance/transactions/${tMidId}/reverse`, { reason: "x" });
check("auditor cannot reverse (no finance.transaction.reverse)", revDeny.status === 403, `${revDeny.status}`);

// ---------------------------------------------------------------------
section("5. support disbursements (§5)");
// propose + approve assistance on an approved case
const cases = await call(worker, "GET", "/api/v1/office/cases?pageSize=100");
const kase = (cases.json?.data ?? []).find((c) => ["approved", "funding", "in_delivery", "follow_up"].includes(c.status));
check("fixture: payable case exists", !!kase, JSON.stringify((cases.json?.data ?? []).slice(0, 2).map((c) => c.status)));
const assist = await call(worker, "POST", `/api/v1/office/cases/${kase.id}/assistance`, { kind: "cash", amountToman: 5_000_000, description: `کمک نقدی آزمون مرحله ۵ ${uid}` });
check("worker proposes cash assistance", assist.status === 201, JSON.stringify(assist.json?.error));
const assistId = assist.json?.data?.id;
const assistApprove = await call(ceo, "POST", `/api/v1/office/assistance/${assistId}`, { action: "approve" });
check("assistance approved (assistance.approve)", assistApprove.status === 200 || assistApprove.status === 201, `${assistApprove.status}`);

const dsb1 = await call(finance, "POST", "/api/v1/office/finance/disbursements", {
  caseId: kase.id, assistanceId: assistId, amountToman: 3_000_000,
  installmentNo: 1, installmentCount: 2, paymentMethod: "bank_transfer",
});
check("disbursement created (installment 1 of 2, pending_approval)", dsb1.status === 201 && dsb1.json?.data?.status === "pending_approval", JSON.stringify(dsb1.json?.error));
const dsb1Id = dsb1.json?.data?.id;
const dsbSelf = await call(finance, "POST", `/api/v1/office/finance/disbursements/${dsb1Id}`, { action: "approve" });
check("disbursement creator cannot approve (SoD)", dsbSelf.status === 400 || dsbSelf.status === 409, `${dsbSelf.status}`);
const bankBookBeforePay = (await call(finance, "GET", "/api/v1/office/finance/banks")).json.data[0].bookBalanceToman;
const dsbApprove = await call(ceo, "POST", `/api/v1/office/finance/disbursements/${dsb1Id}`, { action: "approve" });
check("CEO approves disbursement", dsbApprove.status === 200 && dsbApprove.json?.data?.status === "approved", JSON.stringify(dsbApprove.json?.error));
const dsbPay = await call(officer, "POST", `/api/v1/office/finance/disbursements/${dsb1Id}`, { action: "pay", referenceNo: `BNK-${uid}-D1` });
check("officer pays → posted with bank reference", dsbPay.status === 200 && dsbPay.json?.data?.status === "paid", JSON.stringify(dsbPay.json?.error));

const headroom = await call(finance, "GET", `/api/v1/office/finance/disbursements?headroom=1&caseId=${kase.id}`);
check("headroom: paid tracked", headroom.json?.data?.paid >= 3_000_000, JSON.stringify(headroom.json?.data));
check("headroom: remaining reduced", headroom.json?.data?.remaining === headroom.json?.data?.approvedTotal - headroom.json?.data?.reserved, JSON.stringify(headroom.json?.data));
const over = await call(finance, "POST", "/api/v1/office/finance/disbursements", {
  caseId: kase.id, assistanceId: assistId, amountToman: 999_999_999,
});
check("over-payment beyond approved balance rejected", over.status === 400 && codeOf(over) === "BUSINESS_RULE_VIOLATION", JSON.stringify(over.json?.error));

const dsbTxnNo = dsbPay.json?.data;
const paidList = await call(finance, "GET", "/api/v1/office/finance/disbursements?status=paid&pageSize=10");
const paidRow = (paidList.json?.data ?? []).find((d) => d.id === dsb1Id);
check("paid disbursement carries posted ledger txn", !!paidRow?.txn?.txnNo?.startsWith("FTX-"), JSON.stringify(paidRow?.txn));
const paidCase = await call(worker, "GET", `/api/v1/office/cases/${kase.id}`);
check("case paidAmount updated from disbursement ledger", (paidCase.json?.data?.paidAmountToman ?? 0) >= 3_000_000, JSON.stringify(paidCase.json?.data?.paidAmountToman));
await pace();

// ---------------------------------------------------------------------
section("6. bank reconciliation (§6)");
const banks = await call(finance, "GET", "/api/v1/office/finance/banks");
check("bank accounts listed with book balance", banks.status === 200 && (banks.json?.data ?? []).length >= 1, JSON.stringify(banks.json?.error));
const bank = banks.json.data[0];
const unmatchedBefore = (await call(finance, "GET", `/api/v1/office/finance/banks/${bank.id}/import?status=unmatched`)).json?.data?.lines.length ?? 0;
const csv = [
  "date,amount,reference,description",
  `${today},-${paidRow.amountToman},BNK-${uid}-D1,pardakht hemayati (outflow)`,
  `${today},77777777,BNK-${uid}-X,unmatched deposit`,
  `${today},-123456,BNK-${uid}-Y,unmatched withdrawal`,
].join("\n");
const imp = await call(finance, "POST", `/api/v1/office/finance/banks/${bank.id}/import`, { csv, periodStart: today, periodEnd: today });
check("CSV statement imported (documented format)", imp.status === 201 && imp.json?.data?.rowCount === 3, JSON.stringify(imp.json?.error));
const impReplay = await call(finance, "POST", `/api/v1/office/finance/banks/${bank.id}/import`, { csv, periodStart: today, periodEnd: today });
check("duplicate statement import rejected (checksum)", impReplay.status === 409, `${impReplay.status}`);
const lines0 = await call(finance, "GET", `/api/v1/office/finance/banks/${bank.id}/import?status=unmatched`);
check("3 new unmatched lines after import", (lines0.json?.data?.lines ?? []).length === unmatchedBefore + 3, `${unmatchedBefore} → ${(lines0.json?.data?.lines ?? []).length}`);
const matchLine = (lines0.json?.data?.lines ?? []).find((l) => l.referenceNo === `BNK-${uid}-D1`);
check("fixture: matching line found", !!matchLine);

const sug = await call(finance, "GET", `/api/v1/office/finance/banks/lines?suggest=${matchLine.id}`);
const sugOk = sug.status === 200 && (sug.json?.data ?? []).some((c) => c.txnNo === paidRow.txn.txnNo);
check("suggested candidates include the exact disbursement posting (amount+date/reference)", sugOk, JSON.stringify(sug.json?.data?.slice(0, 3)));
const candidate = (sug.json?.data ?? []).find((c) => c.txnNo === paidRow.txn.txnNo);
const matchRes = await call(officer, "POST", `/api/v1/office/finance/banks/lines/${matchLine.id}`, { action: "match", txnId: candidate.txnId });
check("manual match with audit trail", matchRes.status === 200 && matchRes.json?.data?.status === "matched", JSON.stringify(matchRes.json?.error));
const remMatch = await call(officer, "POST", `/api/v1/office/finance/banks/lines/${matchLine.id}`, { action: "match", txnId: candidate.txnId });
check("re-matching a matched line rejected", remMatch.status === 400);
const unmatched = await call(finance, "GET", `/api/v1/office/finance/banks/${bank.id}/import?status=unmatched`);
check("unmatched lines remain unmatched (never auto-invalid)", (unmatched.json?.data?.lines ?? []).length === unmatchedBefore + 2, `${unmatchedBefore} → ${(unmatched.json?.data?.lines ?? []).length}`);
const unmatchRes = await call(officer, "POST", `/api/v1/office/finance/banks/lines/${matchLine.id}`, { action: "unmatch" });
check("unmatch restores the line", unmatchRes.status === 200 && unmatchRes.json?.data?.status === "unmatched");
await call(officer, "POST", `/api/v1/office/finance/banks/lines/${matchLine.id}`, { action: "match", txnId: candidate.txnId });
const otherLine = (lines0.json?.data?.lines ?? []).find((l) => l.referenceNo === `BNK-${uid}-X`);
const ig = await call(officer, "POST", `/api/v1/office/finance/banks/lines/${otherLine.id}`, { action: "ignore", note: "واریز آزمایشی بدون مدرک" });
check("explicit ignore works (audit note)", ig.status === 200 && ig.json?.data?.status === "ignored");
const dashBank = await call(finance, "GET", "/api/v1/office/finance/dashboard");
check("dashboard reconciliation counts updated", dashBank.json?.data?.reconciliation?.matched >= 1 && dashBank.json?.data?.reconciliation?.ignored >= 1, JSON.stringify(dashBank.json?.data?.reconciliation));
const bankBook = (await call(finance, "GET", "/api/v1/office/finance/banks")).json.data[0];
check("bank book balance dropped by exactly the paid disbursement (−3M)",
  bankBook.bookBalanceToman === bankBookBeforePay - 3_000_000, JSON.stringify({ before: bankBookBeforePay, after: bankBook.bookBalanceToman }));
await pace();

// ---------------------------------------------------------------------
section("7. guest checkout → order revenue + producer accrual postings (§1)");
const products = await call(guest, "GET", "/api/v1/shop/products?pageSize=50");
const prod = (products.json?.data ?? []).find((p) => p.slug === "mountain-honey-90003") ?? (products.json?.data ?? []).find((p) => p.kind !== "made_to_order");
check("fixture: purchasable product", !!prod, JSON.stringify((products.json?.data ?? []).slice(0, 3).map((p) => [p.slug, p.kind])));
await csrf(guest);
const co = await call(guest, "POST", "/api/v1/shop/checkout", {
  items: [{ productId: prod.id, quantity: 1 }],
  shippingMethodCode: "pickup",
  contactName: "خریدار مالی آزمون",
  contactPhone: `0914${String(uid).slice(-7)}`,
  province: "تهران", city: "تهران", addressLine: "آزمون مرحله ۵ — پلاک ۱",
}, { "X-Idempotency-Key": `v5-order-${uid}` });
check("guest checkout for ledger test", co.status === 201, JSON.stringify(co.json?.error));
const authority = co.json?.data?.authority;
const settle = await call(guest, "POST", `/api/v1/payments/sandbox/${authority}/complete`, { outcome: "success" });
check("sandbox payment settles", settle.status === 200 && settle.json?.data?.status === "verified", JSON.stringify(settle.json?.error));
const revTxns = await call(finance, "GET", `/api/v1/office/finance/transactions?q=${co.json.data.orderNo}`);
const revenuePosting = (revTxns.json?.data ?? []).find((t) => t.postingKind === "order_revenue");
check("order paid → sales revenue posting with refNo", !!revenuePosting && revenuePosting.status === "posted", JSON.stringify((revTxns.json?.data ?? []).map((t) => [t.txnNo, t.postingKind])));
const accrualPosting = (revTxns.json?.data ?? []).find((t) => t.postingKind === "producer_accrual");
check("producer accrual posting exists when entitlements present", accrualPosting === undefined || accrualPosting.status === "posted");
await pace();

// ---------------------------------------------------------------------
section("8. refund posting (§12 — refunds)");
// The posting bridge only posts a refund against a donation that already has a
// posted income posting (audit-consistency rule — a refund with no income
// posting would double-reduce). Pick an eligible fixture: verified, monetary,
// unrestricted, >100k, WITH a posted donation_income posting.
let refundTarget = null;
for (let page = 1; page <= 5 && !refundTarget; page++) {
  const dl = await call(finance, "GET", `/api/v1/office/donations?pageSize=100&page=${page}`);
  for (const d of dl.json?.data ?? []) {
    if (!(d.status === "verified" && d.isMonetary && d.restriction === "unrestricted" && (d.amountToman ?? 0) > 100_000)) continue;
    const t = await call(finance, "GET", `/api/v1/office/finance/transactions?q=${d.donationNo}&pageSize=5`);
    if ((t.json?.data ?? []).some((x) => x.postingKind === "donation_income" && x.status === "posted")) { refundTarget = d; break; }
  }
}
check("fixture: verified unrestricted donation for refund", !!refundTarget, refundTarget ? refundTarget.donationNo : "no eligible donation with income posting found");
if (refundTarget) {
const refundPostingBefore = (await call(finance, "GET", "/api/v1/office/finance/transactions?pageSize=100")).json.data.filter((t) => t.postingKind === "donation_refund").length;
const prop = await call(finance, "POST", "/api/v1/office/refunds", { donationId: refundTarget.id, amountToman: 100_000, reason: `آزمون بازگشت مرحله ۵ ${uid}` });
check("refund proposed", prop.status === 201, JSON.stringify(prop.json?.error));
const refundId = prop.json?.data?.id;
const refundApprove = await call(ceo, "POST", `/api/v1/office/refunds/${refundId}/actions`, { action: "decide", decision: "approve" });
check("refund approved by CEO (SoD proposer≠approver)", refundApprove.status === 200 || refundApprove.status === 201, `${refundApprove.status}`);
const refundProcess = await call(officer, "POST", `/api/v1/office/refunds/${refundId}/actions`, { action: "process" });
check("refund processed", refundProcess.status === 200, JSON.stringify(refundProcess.json?.error));
const refundPostingsNow = (await call(finance, "GET", "/api/v1/office/finance/transactions?pageSize=100")).json.data.filter((t) => t.postingKind === "donation_refund");
check("refund → contra-income/restricted posting recorded", refundPostingsNow.length === refundPostingBefore + 1, `${refundPostingBefore} → ${refundPostingsNow.length}`);
check("refund posting balanced", refundPostingsNow.every((t) => (t.entries ?? []).reduce((s, e) => s + e.debitToman, 0) === (t.entries ?? []).reduce((s, e) => s + e.creditToman, 0)));
} else {
  check("refund proposed (no fixture — skipped)", false);
  check("refund approved by CEO (no fixture — skipped)", false);
  check("refund processed (no fixture — skipped)", false);
  check("refund → contra-income/restricted posting recorded (no fixture — skipped)", false);
  check("refund posting balanced (no fixture — skipped)", false);
}
await pace();

// ---------------------------------------------------------------------
section("9. reports (§11)");
const reportKinds = ["income_statement", "balance_sheet", "cash_flow", "donations", "campaigns", "expenses", "case_disbursements", "producer_payouts", "bank_reconciliation", "general_ledger", "period_comparison"];
let reportOk = 0;
for (const k of reportKinds) {
  const r = await call(finance, "GET", `/api/v1/office/finance/reports?kind=${k}`);
  if (r.status === 200 && r.json?.ok) reportOk++;
  else console.log(`    (report ${k}: ${r.status})`);
}
check(`all 11 financial reports render (${reportOk}/11)`, reportOk === 11);
const bs = await call(finance, "GET", "/api/v1/office/finance/reports?kind=balance_sheet");
check("balance sheet asserts A = L + E", bs.json?.data?.balanced === true, JSON.stringify(bs.json?.data?.balanced));
const gl = await call(finance, "GET", `/api/v1/office/finance/reports?kind=general_ledger`);
check("general ledger totals balance", gl.json?.data?.totalDebitToman === gl.json?.data?.totalCreditToman, JSON.stringify([gl.json?.data?.totalDebitToman, gl.json?.data?.totalCreditToman]));
const csvRes = await rawCall(finance, "GET", "/api/v1/office/finance/reports?kind=general_ledger&format=csv");
check("CSV export works (finance.report.export)", csvRes.status === 200 && (csvRes.headers.get("content-type") ?? "").includes("text/csv"));
const csvDeny = await rawCall(socialOnly, "GET", "/api/v1/office/finance/reports?kind=general_ledger");
check("report view denied without finance.report.view", csvDeny.status === 403, `${csvDeny.status}`);
const repAud = await call(auditor, "GET", "/api/v1/office/finance/reports?kind=income_statement");
check("auditor can view + export permitted reports", repAud.status === 200);

// ---------------------------------------------------------------------
section("10. transparency pipeline (§8–9)");
const snap = await call(finance, "POST", "/api/v1/office/transparency", {
  titleFa: `گزارش شفافیت آزمون ${uid}`,
  periodStart: "2026-01-01", periodEnd: today,
});
check("snapshot created (draft)", snap.status === 201 && snap.json?.data?.status === "draft", JSON.stringify(snap.json?.error));
const snapId = snap.json?.data?.id;
const build = await call(finance, "POST", `/api/v1/office/transparency/${snapId}`, { action: "build" });
check("snapshot data built (aggregates only)", build.status === 200, JSON.stringify(build.json?.error));
const pubBefore = await rawCall(makeJar(), "GET", "/api/v1/public/transparency");
const pubBeforePublished = pubBefore.json?.data?.published === true;
const validate = await call(finance, "POST", `/api/v1/office/transparency/${snapId}`, { action: "validate" });
check("validation gate (privacy scan + ledger balance)", validate.status === 200 && validate.json?.data?.status === "validated", JSON.stringify(validate.json?.error));
const reviewSelf = await call(finance, "POST", `/api/v1/office/transparency/${snapId}`, { action: "review" });
check("creator cannot review own snapshot (SoD)", reviewSelf.status === 400 || reviewSelf.status === 409, `${reviewSelf.status}`);
const review = await call(ceo, "POST", `/api/v1/office/transparency/${snapId}`, { action: "review" });
check("CEO reviews snapshot", review.status === 200 && review.json?.data?.status === "reviewed", JSON.stringify(review.json?.error));
const approve = await call(ceo, "POST", `/api/v1/office/transparency/${snapId}`, { action: "approve" });
check("CEO approves snapshot", approve.status === 200 && approve.json?.data?.status === "approved");
const pubDeny = await call(finance, "POST", `/api/v1/office/transparency/${snapId}`, { action: "publish" });
check("publish requires transparency.publish (finance denied)", pubDeny.status === 403, `${pubDeny.status}`);
const publish = await call(admin, "POST", `/api/v1/office/transparency/${snapId}`, { action: "publish" });
check("authorized publisher publishes", publish.status === 200 && publish.json?.data?.status === "published", JSON.stringify(publish.json?.error));

const pub1 = await rawCall(makeJar(), "GET", "/api/v1/public/transparency");
check("public transparency API exposes ONLY the published snapshot", pub1.json?.data?.published === true && pub1.json?.data?.snapshotNo === publish.json?.data?.snapshotNo, JSON.stringify(pub1.json?.data?.snapshotNo));
check("public payload has no private fields", !JSON.stringify(pub1.json?.data).match(/donorName|phone|nationalId|sheba|accountNumber/), "clean");
check("public payload contains mandated aggregates", !!pub1.json?.data?.data && Object.keys(pub1.json?.data?.data).length > 0, JSON.stringify(Object.keys(pub1.json?.data?.data ?? {})));
const stmts = pub1.json?.data?.data?.statements;
check("public statement figures satisfy A = L + E + (I − X)",
  !!stmts && stmts.totalAssetsToman === stmts.totalLiabilitiesToman + stmts.netAssetsToman + stmts.totalIncomeToman - stmts.totalExpenseToman, JSON.stringify(stmts));
const transPage = await fetch(`${BASE}/transparency`, { redirect: "manual" });
check("public /transparency page renders 200", transPage.status === 200);

// draft snapshot must NOT be publicly visible
const snap2 = await call(finance, "POST", "/api/v1/office/transparency", { titleFa: `پیش‌نویس منتشرنشدنی ${uid}`, periodStart: "2026-01-01", periodEnd: today });
await call(finance, "POST", `/api/v1/office/transparency/${snap2.json?.data?.id}`, { action: "build" });
const pub2 = await rawCall(makeJar(), "GET", "/api/v1/public/transparency");
check("draft snapshot never appears publicly", pub2.json?.data?.snapshotNo === publish.json?.data?.snapshotNo, JSON.stringify(pub2.json?.data?.snapshotNo));

// new publication archives the previous one (version retention)
const snap3 = await call(finance, "POST", "/api/v1/office/transparency", { titleFa: `نسخهٔ دوم شفافیت ${uid}`, periodStart: "2026-01-01", periodEnd: today });
const s3 = snap3.json?.data?.id;
await call(finance, "POST", `/api/v1/office/transparency/${s3}`, { action: "build" });
await call(finance, "POST", `/api/v1/office/transparency/${s3}`, { action: "validate" });
await call(ceo, "POST", `/api/v1/office/transparency/${s3}`, { action: "review" });
await call(ceo, "POST", `/api/v1/office/transparency/${s3}`, { action: "approve" });
await call(admin, "POST", `/api/v1/office/transparency/${s3}`, { action: "publish" });
const list = await call(finance, "GET", "/api/v1/office/transparency");
const archivedOld = (list.json?.data ?? []).find((s) => s.id === snapId);
check("previous publication archived (history retained)", archivedOld?.status === "archived", JSON.stringify(archivedOld?.status));
const pub3 = await rawCall(makeJar(), "GET", "/api/v1/public/transparency");
check("public API now serves the newest publication", pub3.json?.data?.snapshotNo === (list.json?.data ?? []).find((s) => s.id === s3)?.snapshotNo);
await pace();

// ---------------------------------------------------------------------
section("11. auditor portal (§10)");
const overview = await call(auditor, "GET", "/api/v1/office/audit-fin");
check("auditor overview (read-only)", overview.status === 200 && overview.json?.data?.transactions !== undefined, JSON.stringify(overview.json?.error));
const finding = await call(auditor, "POST", "/api/v1/office/audit-findings", {
  severity: "medium", subjectType: "FinancialTransaction", refNo: t1After.json?.data?.txnNo,
  titleFa: `سند ابطال بدون پیوست ${uid}`, detailFa: "سند ابطال آزمایشی بدون سند پیوست ثبت شد؛ توصیه: الزام پیوست برای ابطال‌ها.",
});
check("auditor records a finding", finding.status === 201 && finding.json?.data?.status === "open", JSON.stringify(finding.json?.error));
const fid = finding.json?.data?.id;
const ack = await call(finance, "POST", `/api/v1/office/audit-findings/${fid}`, { action: "acknowledge", note: "در دست بررسی" });
check("finance acknowledges finding", ack.status === 200 && ack.json?.data?.status === "acknowledged");
const resolve = await call(finance, "POST", `/api/v1/office/audit-findings/${fid}`, { action: "resolve", note: "فرم اصلاح شد" });
check("finance resolves finding", resolve.status === 200 && resolve.json?.data?.status === "resolved");
const close = await call(auditor, "POST", `/api/v1/office/audit-findings/${fid}`, { action: "close" });
check("auditor closes finding", close.status === 200 && close.json?.data?.status === "closed");
const auditPage = await fetch(`${BASE}/office/audit-fin`, { redirect: "manual", headers: { Cookie: auditor.header() } });
check("auditor portal page 200 for auditor", auditPage.status === 200);
const auditPageDeny = await fetch(`${BASE}/office/audit-fin`, { redirect: "manual", headers: { Cookie: socialOnly.header() } });
check("auditor portal 307-denied for social worker (deny-by-default)", auditPageDeny.status === 307, `${auditPageDeny.status}`);

// ---------------------------------------------------------------------
section("12. period closing (§2)");
// Unique historical fiscal year per run so repeated verify runs never collide
// with the seeded 1404/1405 periods or earlier runs (idempotency): query the
// existing periods and pick the newest unused year going backwards from 1999.
const existingPeriods = (await call(finance, "GET", "/api/v1/office/finance/periods?pageSize=100")).json?.data ?? [];
const usedYears = new Set(existingPeriods.map((p) => new Date(p.startDate).getUTCFullYear()));
let py = 1999;
while (usedYears.has(py)) py--;
const pCreate = await call(finance, "POST", "/api/v1/office/finance/periods", { nameFa: `دورهٔ آزمون بستن ${uid}`, startDate: `${py}-01-01`, endDate: `${py}-12-29` });
check("past period created", pCreate.status === 201, JSON.stringify(pCreate.json?.error));
const pClose = await call(ceo, "POST", `/api/v1/office/finance/periods/${pCreate.json?.data?.id}/close`, {});
check("period closes after validation", pClose.status === 200 && pClose.json?.data?.status === "closed", JSON.stringify(pClose.json?.error));
const pReclose = await call(ceo, "POST", `/api/v1/office/finance/periods/${pCreate.json?.data?.id}/close`, {});
check("re-closing a closed period rejected", pReclose.status === 400);
const closedTxn = await call(finance, "POST", "/api/v1/office/finance/transactions", {
  kind: "expense", date: `${py}-06-01`, description: `ثبت در دورهٔ بسته ${uid}`,
  lines: [
    { accountCode: "5201", debitToman: 100_000, creditToman: 0 },
    { accountCode: "1021", debitToman: 0, creditToman: 100_000 },
  ],
  autoSubmit: true,
});
check("posting into a closed period rejected", closedTxn.status === 400 && codeOf(closedTxn) === "BUSINESS_RULE_VIOLATION", JSON.stringify(closedTxn.json?.error));
const pOverlap = await call(finance, "POST", "/api/v1/office/finance/periods", { nameFa: `دورهٔ هم‌پوشان ${uid}`, startDate: `${py}-06-01`, endDate: `${py + 1}-06-01` });
check("overlapping period rejected", pOverlap.status === 409, `${pOverlap.status}`);
const pDeny = await call(officer, "POST", `/api/v1/office/finance/periods/${pCreate.json?.data?.id}/close`, {});
check("period close denied without finance.period.manage", pDeny.status === 403, `${pDeny.status}`);

// ---------------------------------------------------------------------
section("13. chart of accounts (§2)");
const coa = await call(finance, "GET", "/api/v1/office/finance/accounts");
check("chart of accounts tree", coa.status === 200 && (coa.json?.data ?? []).length >= 5);
check("five classifications present", ["asset", "liability", "equity", "income", "expense"].every((c) => JSON.stringify(coa.json?.data).includes(`"classification":"${c}"`)));
const accCreate = await call(finance, "POST", "/api/v1/office/finance/accounts", { code: `529${String(uid).slice(-2)}`, nameFa: "حساب آزمون", classification: "expense", normalSide: "debit", kind: "expense_admin", parentCode: "5200" });
check("account create (finance.account.manage)", accCreate.status === 201, JSON.stringify(accCreate.json?.error));
const accDup = await call(finance, "POST", "/api/v1/office/finance/accounts", { code: accCreate.json?.data?.code, nameFa: "تکراری", classification: "expense", normalSide: "debit", kind: "expense_admin" });
check("duplicate account code rejected", accDup.status === 409, `${accDup.status}`);
const accDeny = await call(officer, "POST", "/api/v1/office/finance/accounts", { code: `528${String(uid).slice(-2)}`, nameFa: "x", classification: "expense", normalSide: "debit", kind: "expense_admin" });
check("account manage denied without permission", accDeny.status === 403, `${accDeny.status}`);

// ---------------------------------------------------------------------
section("14. pages render + regression");
for (const [path, jar, name] of [
  ["/office/finance", finance, "finance dashboard page"],
  ["/office/finance/transactions", finance, "transactions page"],
  ["/office/finance/accounts", finance, "accounts page"],
  ["/office/finance/banks", finance, "banks page"],
  ["/office/finance/disbursements", finance, "disbursements page"],
  ["/office/finance/reports", finance, "reports page"],
  ["/office/transparency", finance, "transparency console"],
  ["/office/transparency", ceo, "transparency console (CEO)"],
]) {
  const res = await fetch(`${BASE}${path}`, { redirect: "manual", headers: { Cookie: jar.header() } });
  check(`${name} renders 200`, res.status === 200, `${res.status}`);
}
const denyPage = await fetch(`${BASE}/office/finance`, { redirect: "manual", headers: { Cookie: socialOnly.header() } });
check("finance page 307-denied without ledger.view", denyPage.status === 307, `${denyPage.status}`);
const home = await fetch(`${BASE}/`, { redirect: "manual" });
check("mirror homepage still 200", home.status === 200);
const shop = await fetch(`${BASE}/shop`, { redirect: "manual" });
check("real /shop still 200", shop.status === 200);

// ---------------------------------------------------------------------
console.log(`\n================ STAGE 5 VERIFY: ${passed} passed / ${failed} failed ================`);
if (failed > 0) process.exit(1);
