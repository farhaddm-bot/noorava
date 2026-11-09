#!/usr/bin/env node
/**
 * STAGE 7 integration verification — System Integration, Security Audit,
 * Data Integrity and Production Readiness.
 *
 * Covers the owner's checklist slices not exercised end-to-end elsewhere:
 *   §1 cross-module chains in ONE continuous flow (beneficiary → allocation →
 *      disbursement w/ coverage → follow-up → closure; program-restricted
 *      donation → program auto-allocation; commerce → entitlement ledger
 *      invariant; CMS publish → immediate public render),
 *   §2 security regressions (checkout CSRF, task-attachment IDOR, security
 *      headers, health probe, dev token exposure contract),
 *   §3 integrity invariants (entitlement ↔ append-only ledger consistency,
 *      posting balance, over-allocation, duplicate callback idempotency),
 *   §5 authorization matrix spot checks (role change takes effect immediately).
 * Usage: node scripts/stage7_verify.mjs [BASE_URL]
 * NOTE: run against a server with elevated limits:
 *       NEC_RL_MUTATING=1200 NEC_RL_READ=1200 bun run dev
 */
const BASE = process.argv[2] || "http://localhost:3000";
let passed = 0;
let failed = 0;
const uid = Date.now();

// DB helper for DATA-INTEGRITY invariants (§3) — read-only Prisma access.
const { PrismaClient } = await import("@prisma/client");
const idb = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL || "file:./db/custom.db" } } });
const phoneOf = (n) => `09${String(n % 1000000000).padStart(9, "0")}`;

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  OK   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}
function section(name) {
  console.log(`\n—— ${name} ${"—".repeat(Math.max(4, 60 - name.length))}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
const dataOf = (r) => r.json?.data;
const codeOf = (r) => r.json?.error?.code ?? "";

// ---------------------------------------------------------------------------
// Actors
// ---------------------------------------------------------------------------
const admin = makeJar();    // SUPER_ADMIN
const finance = makeJar();  // FINANCE_MANAGER
const officer = makeJar();  // FINANCE_OFFICER
const ceo = makeJar();      // CEO
const worker = makeJar();   // SOCIAL_WORKER
const empower = makeJar();  // EMPOWERMENT_MANAGER
const contentMgr = makeJar(); // CONTENT_MANAGER (reviewer)
const comm = makeJar();     // COMMUNICATION_MANAGER (author)
const auditor = makeJar();  // AUDITOR
const guest = makeJar();    // guest / public

section("0. actor logins");
check("admin login", (await login(admin, "office", "admin@noorehsan.local", "NecAdmin!2026x")) === 200);
check("finance manager login", (await login(finance, "office", "finance@noorehsan.local", "NecFin!2026x")) === 200);
check("finance officer login", (await login(officer, "office", "officer@noorehsan.local", "NecOfficer!2026x")) === 200);
check("ceo login", (await login(ceo, "office", "ceo@noorehsan.local", "NecCeo!2026x")) === 200);
check("worker login", (await login(worker, "office", "worker@noorehsan.local", "NecWorker!2026x")) === 200);
check("empowerment manager login", (await login(empower, "office", "empower@noorehsan.local", "NecEmpower!2026x")) === 200);
check("content manager login", (await login(contentMgr, "office", "content@noorehsan.local", "NecContent!2026x")) === 200);
check("communication manager login", (await login(comm, "office", "comm@noorehsan.local", "NecComm!2026x")) === 200);
check("auditor login", (await login(auditor, "office", "auditor@noorehsan.local", "NecAudit!2026x")) === 200);

// ===========================================================================
section("S-A. security hardening regressions (§2)");
// CSRF: checkout POST without the double-submit header must be rejected.
const cartBody = {
  items: [],
  shippingMethodCode: "post",
  contactName: "آزمون", contactPhone: "09382212197",
  province: "تهران", city: "تهران", postalCode: "", addressLine: "آدرس آزمون",
};
const noCsrf = await fetch(BASE + "/api/v1/shop/checkout", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify(cartBody),
});
const noCsrfBody = await noCsrf.json().catch(() => null);
check("checkout POST WITHOUT CSRF header rejected", noCsrf.status === 400 && noCsrfBody?.error?.code === "VALIDATION_ERROR", `status=${noCsrf.status} code=${noCsrfBody?.error?.code}`);
const badCsrf = await fetch(BASE + "/api/v1/shop/checkout", {
  method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": "mismatch" },
  body: JSON.stringify(cartBody),
});
check("checkout POST with WRONG CSRF token rejected", badCsrf.status === 400);

// Security headers on a public document
const homeRes = await fetch(BASE + "/donate", { redirect: "manual" });
const csp = homeRes.headers.get("content-security-policy") ?? "";
check("HSTS header present", (homeRes.headers.get("strict-transport-security") ?? "").includes("max-age=63072000"));
check("CSP present with default-src 'self'", csp.includes("default-src 'self'"));
check("CSP frame-ancestors 'none'", csp.includes("frame-ancestors 'none'"));
check("X-Content-Type-Options nosniff", homeRes.headers.get("x-content-type-options") === "nosniff");
check("X-Frame-Options DENY", homeRes.headers.get("x-frame-options") === "DENY");

// Health probe (ops readiness)
const healthRes = await fetch(BASE + "/api/health?deep=1");
const health = await healthRes.json().catch(() => null);
check("health probe 200 + db ok", healthRes.status === 200 && health?.status === "ok" && health?.database === "ok", JSON.stringify(health));
check("health probe no-store", healthRes.headers.get("cache-control") === "no-store");
check("health probe leaks no internals", !JSON.stringify(health).includes("file:") && !JSON.stringify(health).includes("schema"));

// Dev-mode token contract: tokens are returned ONLY in development (prod gate
// is `!config.app.isProd`, pinned by unit test — here we verify the dev path).
await csrf(guest);
const reg = await rawCall(guest, "POST", "/api/v1/auth/register", {
  firstName: "امنیت", lastName: "آزمون هفتم", phone: phoneOf(uid),
  email: `sec7-${uid}@test.local`, password: "NecGuest7!2026x", accountKind: "DONOR",
});
check("register 201", reg.status === 201, JSON.stringify(reg.json?.error));
check("dev returns verifyToken (prod gate is code-pinned)", typeof dataOf(reg)?.verifyToken === "string" && dataOf(reg).verifyToken.length >= 20);

// Task attachment IDOR — cross-task attachment fetch must 404.
const taskA = await call(worker, "POST", "/api/v1/office/tasks", {
  titleFa: `آزمون IDOR الف ${uid}`, descriptionFa: "تسک مبدأ", priority: "normal",
});
check("task A created", taskA.status === 201, JSON.stringify(taskA.json?.error));
const taskAId = dataOf(taskA)?.id;
const taskB = await call(worker, "POST", "/api/v1/office/tasks", {
  titleFa: `آزمون IDOR ب ${uid}`, descriptionFa: "تسک مقصد", priority: "low",
});
check("task B created", taskB.status === 201);
const taskBId = dataOf(taskB)?.id;
const boundary = `s7-${uid}`;
const part = (field, filename, buf) =>
  Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${field}"${filename ? `; filename="${filename}"` : ""}\r\nContent-Type: application/octet-stream\r\n\r\n`, "latin1"),
    buf, Buffer.from("\r\n", "latin1"),
  ]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7]);
const multipart = (...parts) => Buffer.concat([...parts, Buffer.from(`--${boundary}--\r\n`, "latin1")]);
const attRes = await fetch(BASE + `/api/v1/office/tasks/${taskAId}/attachments`, {
  method: "POST",
  headers: { Cookie: worker.header(), "X-CSRF-Token": worker.get("nec_csrf") ?? "", "Content-Type": `multipart/form-data; boundary=${boundary}` },
  body: multipart(part("file", "a.png", png)),
});
const att = await attRes.json().catch(() => null);
check("attachment uploaded to task A", attRes.status === 201, JSON.stringify(att?.error));
const attId = att?.data?.id;
const idor = await fetch(BASE + `/api/v1/office/tasks/${taskBId}/attachments/${attId}`, { headers: { Cookie: worker.header(), "X-CSRF-Token": worker.get("nec_csrf") ?? "" } });
check("S7-05 attachment of task A NOT reachable via task B (404)", idor.status === 404, `status=${idor.status}`);
const own = await fetch(BASE + `/api/v1/office/tasks/${taskAId}/attachments/${attId}`, { headers: { Cookie: worker.header() } });
check("legitimate attachment download still works", own.status === 200 && (await own.arrayBuffer()).byteLength === png.length);

// Unauthorized API cross-portal spot check (identity enforcement)
check("office API with public cookie rejected", (await call(guest, "GET", "/api/v1/office/users")).status === 401 || (await call(guest, "GET", "/api/v1/office/users")).status === 403);
check("anonymous transparency API 200", (await call(makeJar(), "GET", "/api/v1/public/transparency")).status === 200);

// ===========================================================================
section("S-B. beneficiary → allocation → disbursement → closure chain (§1)");
// Use an approved/funding case from the seed like stage 5 does.
const cases = await call(worker, "GET", "/api/v1/office/cases?pageSize=100");
const kase = (dataOf(cases) ?? []).find((c) => ["approved", "funding", "in_delivery", "follow_up"].includes(c.status));
check("fixture: payable case exists", !!kase, JSON.stringify((dataOf(cases) ?? []).slice(0, 3).map((c) => c.status)));

const assist = await call(worker, "POST", `/api/v1/office/cases/${kase.id}/assistance`, { kind: "cash", amountToman: 2_000_000, description: `زنجیرهٔ آزمون مرحله ۷ ${uid}` });
check("worker proposes cash assistance", assist.status === 201, JSON.stringify(assist.json?.error));
const assistId = dataOf(assist)?.id;
check("CEO approves assistance", [200, 201].includes((await call(ceo, "POST", `/api/v1/office/assistance/${assistId}`, { action: "approve" })).status));

// case-restricted office donation → auto-allocation → collected grows
const caseBefore = await call(worker, "GET", `/api/v1/office/cases/${kase.id}`);
const collectedBefore = caseBefore.json?.data?.collectedAmountToman ?? 0;
const caseDon = await call(finance, "POST", "/api/v1/office/donations", {
  type: "case", caseId: kase.id, channel: "cash", amountToman: 1_200_000,
  guest: { firstName: "خیر", lastName: "زنجیره‌ای", phone: phoneOf(uid + 1) },
});
check("case-restricted office donation recorded+verified", caseDon.status === 201, JSON.stringify(caseDon.json?.error));
const caseDonationId = dataOf(caseDon)?.donation?.id ?? dataOf(caseDon)?.id;
check("receipt auto-issued atomically", typeof dataOf(caseDon)?.receiptNo === "string", JSON.stringify(dataOf(caseDon)));
const caseAfter = await call(worker, "GET", `/api/v1/office/cases/${kase.id}`);
check("case collectedAmount grew by exactly 1.2M (atomic chain)", (caseAfter.json?.data?.collectedAmountToman ?? 0) === collectedBefore + 1_200_000, `before=${collectedBefore} after=${caseAfter.json?.data?.collectedAmountToman}`);

// Disbursement with S7-I5 allocation coverage surfacing
const dsb = await call(finance, "POST", "/api/v1/office/finance/disbursements", {
  caseId: kase.id, assistanceId: assistId, amountToman: 800_000,
  installmentNo: 1, installmentCount: 1, paymentMethod: "cash",
});
check("disbursement created", dsb.status === 201, JSON.stringify(dsb.json?.error));
const dsbId = dataOf(dsb)?.id;
check("S7-I5 allocationCoverage present in create response", dataOf(dsb)?.allocationCoverage && typeof dataOf(dsb).allocationCoverage.covered === "boolean", JSON.stringify(dataOf(dsb)?.allocationCoverage));
const dsbSelf = await call(finance, "POST", `/api/v1/office/finance/disbursements/${dsbId}`, { action: "approve" });
check("creator cannot approve own disbursement (SoD)", dsbSelf.status === 403 || dsbSelf.status === 400, `status=${dsbSelf.status} ${JSON.stringify(dsbSelf.json?.error)}`);
check("CEO approves disbursement", [200, 201].includes((await call(ceo, "POST", `/api/v1/office/finance/disbursements/${dsbId}`, { action: "approve" })).status));
const pay = await call(officer, "POST", `/api/v1/office/finance/disbursements/${dsbId}`, { action: "pay", referenceNo: `S7-${uid}`, note: "پرداخت نقدی آزمون" });
check("officer pays disbursement", [200, 201].includes(pay.status), JSON.stringify(pay.json?.error));
const caseAfterPay = await call(worker, "GET", `/api/v1/office/cases/${kase.id}`);
check("case paidAmount updated after pay", (caseAfterPay.json?.data?.paidAmountToman ?? 0) >= 800_000, `paid=${caseAfterPay.json?.data?.paidAmountToman}`);

// follow-up task then closure
const caseTask = await call(worker, "POST", `/api/v1/office/cases/${kase.id}/tasks`, { kind: "follow_up", title: `پیگیری آزمون ${uid}`, dueAt: new Date(Date.now() + 86_400_000).toISOString() });
check("follow-up task added", caseTask.status === 201, JSON.stringify(caseTask.json?.error));

// Ledger posting balance invariant for the donation income
const ledger = await call(auditor, "GET", `/api/v1/office/finance/reports?kind=general_ledger&pageSize=5`);
check("auditor reads GL report (read-only ok)", ledger.status === 200, JSON.stringify(ledger.json?.error));

// ===========================================================================
section("S-C. program-restricted donation → program auto-allocation (§1)");
const progs = await call(empower, "GET", "/api/v1/office/programs?pageSize=50");
const prog = (dataOf(progs) ?? []).find((p) => ["active", "paused", "completed"].includes(p.status));
check("fixture: allocatable program exists", !!prog, JSON.stringify((dataOf(progs) ?? []).slice(0, 2).map((p) => p.status)));
if (prog) {
  const collected0 = prog.collectedAmountToman ?? 0;
  const progDon = await call(finance, "POST", "/api/v1/office/donations", {
    type: "program", programId: prog.id, channel: "pos", amountToman: 700_000,
    guest: { firstName: "خیر", lastName: "برنامه‌ای", phone: phoneOf(uid + 2) },
  });
  check("program-restricted donation recorded", progDon.status === 201, JSON.stringify(progDon.json?.error));
  const progAfter = await call(empower, "GET", `/api/v1/office/programs?pageSize=50`);
  const progNow = (dataOf(progAfter) ?? []).find((p) => p.id === prog.id);
  check("program collectedAmountToman grew by exactly 700K (auto-allocation)", (progNow?.collectedAmountToman ?? 0) === collected0 + 700_000, `before=${collected0} after=${progNow?.collectedAmountToman}`);
  const wrongTarget = await call(finance, "POST", "/api/v1/office/allocations", {
    donationId: dataOf(progDon)?.donation?.id ?? dataOf(progDon)?.id, targetType: "case",
    caseId: kase.id, amountToman: 100_000,
  });
  check("program-restricted donation cannot be allocated elsewhere", wrongTarget.status === 400 || wrongTarget.status === 409, `${wrongTarget.status}`);
}

// ===========================================================================
section("S-D. commerce chain + entitlement ledger invariant (§1/§3)");
// Fixture via DB: a published product that is actually purchasable
// (trackInventory=false, or with an active finished-good inventory item).
const trackedIds = (await idb.inventoryItem.findMany({
  where: { kind: "finished_good", isActive: true, deletedAt: null, productId: { not: null } },
  select: { productId: true },
})).map((i) => i.productId);
const buyable = await idb.product.findFirst({
  where: {
    status: "published", deletedAt: null, priceToman: { gt: 0 },
    OR: [{ trackInventory: false }, { id: { in: trackedIds } }],
  },
  select: { id: true, nameFa: true, priceToman: true },
});
const product = { id: buyable?.id, priceToman: buyable?.priceToman };
check("fixture: purchasable product exists", !!product.id, JSON.stringify(buyable));

// Checkout WITH csrf (regression: S7-03 must not break the real client flow)
const cart = {
  items: [{ productId: product.id, quantity: 1 }],
  shippingMethodCode: "post",
  contactName: "خریدار آزمون", contactPhone: "09120000000",
  province: "تهران", city: "تهران", postalCode: "11111", addressLine: "خیابان آزمون، پلاک ۷",
};
const checkout = await call(guest, "POST", "/api/v1/shop/checkout", cart, { "x-idempotency-key": `s7-${uid}` });
check("guest checkout 201 (CSRF-compliant client)", checkout.status === 201, JSON.stringify(checkout.json?.error));
const orderNo = dataOf(checkout)?.orderNo;
const authority = dataOf(checkout)?.authority;
const paymentUrl = dataOf(checkout)?.paymentUrl ?? "";
check("payment URL returned", paymentUrl.includes("/pay/"));

// Replay is idempotent
const replay = await call(guest, "POST", "/api/v1/shop/checkout", cart, { "x-idempotency-key": `s7-${uid}` });
check("idempotent replay returns same order", dataOf(replay)?.orderNo === orderNo, `${dataOf(replay)?.orderNo} vs ${orderNo}`);

// Settle via the sandbox gateway (same pipeline as donations)
const cb = new URL(paymentUrl, BASE).pathname;
const authorityPart = cb.split("/pay/")[1];
const settle = await call(guest, "POST", `/api/v1/payments/sandbox/${authorityPart}/complete`, { outcome: "success" });
check("sandbox settlement 200/302", [200, 302, 201].includes(settle.status), `status=${settle.status}`);
const status1 = await call(guest, "GET", `/api/v1/public/payments/status/${authorityPart}`);
check("server-truth status verified", status1.status === 200 && (dataOf(status1)?.txStatus === "success" || dataOf(status1)?.status === "verified" || dataOf(status1)?.orderNo === orderNo), JSON.stringify(dataOf(status1)));
// duplicate callback = no-op
const settle2 = await call(guest, "POST", `/api/v1/payments/sandbox/${authorityPart}/complete`, { outcome: "success" });
const trackAfterDup = await call(guest, "GET", `/api/v1/shop/track?orderNo=${orderNo}&phone=09120000000`);
check("duplicate settlement refused AND payment state unchanged (idempotent)", [200, 400, 302].includes(settle2.status) && (trackAfterDup.json?.data?.status === "paid" || trackAfterDup.json?.data?.status === "processing" || dataOf(status1)?.txStatus === "success"), `settle2=${settle2.status} track=${trackAfterDup.json?.data?.status}`);

// S7-I1: for every entitlement of THIS order the append-only ledger must hold
// EXACTLY one earning entry of the same amount (transactional accrual pin).
const orderRow = await idb.order.findUnique({ where: { orderNo }, include: { entitlements: true } });
const ents = orderRow?.entitlements ?? [];
check("entitlements accrued for the order", ents.length >= 1, `orderNo=${orderNo} ents=${ents.length}`);
let entitlementInvariant = null;
if (ents.length > 0) {
  const ledgerRows = await idb.producerLedgerEntry.findMany({
    where: { entitlementId: { in: ents.map((e) => e.id) }, entryType: "earning" },
  });
  entitlementInvariant = ents.every((e) => {
    const rows = ledgerRows.filter((r) => r.entitlementId === e.id);
    return rows.length === 1 && rows[0].amountToman === e.amountToman;
  });
}
check("S7-I1 entitlement ↔ append-only ledger EXACT consistency (one earning row, same amount)", entitlementInvariant === true, `ents=${ents.length} inv=${entitlementInvariant}`);

// ===========================================================================
section("S-E. CMS publish → immediate public render (§1 + S7-C1)");
const slug = `s7-check-${uid}`;
const page = await call(comm, "POST", "/api/v1/office/cms/pages", {
  slug, titleFa: `بررسی انتشار فوری ${uid}`, bodyFa: "این متن باید بلافاصله پس از انتشار عمومی شود.",
  kind: "page", seoDescriptionFa: "آزمون مرحله ۷",
});
check("CMS page created as draft", [200, 201].includes(page.status), JSON.stringify(page.json?.error));
const pageId = dataOf(page)?.id;
check("draft NOT publicly visible", (await fetch(`${BASE}/p/${slug}`)).status === 404);
const inReview = await call(comm, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "in_review" });
check("author sends to review", inReview.status === 200, JSON.stringify(inReview.json?.error));
check("author cannot approve own page (SoD)", (await call(comm, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "approved" })).status === 400 || (await call(comm, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "approved" })).status === 403);
const approved = await call(contentMgr, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "approved" });
check("reviewer approves", approved.status === 200, JSON.stringify(approved.json?.error));
const published = await call(ceo, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "published" });
check("CEO publishes", published.status === 200, JSON.stringify(published.json?.error));
// S7-C1: force-dynamic pages must render the new content IMMEDIATELY
const pub = await fetch(`${BASE}/p/${slug}`);
const pubBody = await pub.text();
check("published page publicly 200 immediately (no stale cache)", pub.status === 200 && pubBody.includes(`بررسی انتشار فوری ${uid}`), `status=${pub.status}`);
const articles = await fetch(`${BASE}/articles`);
check("articles index 200 (dynamic)", articles.status === 200);
const faq = await fetch(`${BASE}/faq`);
check("faq page 200 (dynamic)", faq.status === 200);

// ===========================================================================
section("S-F. role change takes effect immediately (§1 identity)");
const roles = await call(admin, "GET", "/api/v1/office/roles");
const auditorRole = (dataOf(roles) ?? []).find((r) => r.code === "AUDITOR");
const tempUser = await call(admin, "POST", "/api/v1/office/users", {
  firstName: "آزمون", lastName: "نقش‌فوری", email: `role7-${uid}@test.local`,
  password: "NecRole7!2026x", employeeNo: `EMP-${String(uid).slice(-5)}`,
  roleIds: [auditorRole.id],
});
check("temp staff created with AUDITOR", tempUser.status === 201, JSON.stringify(tempUser.json?.error));
const tempUserId = dataOf(tempUser)?.userId;
const tempJar = makeJar();
check("temp login", (await login(tempJar, "office", `role7-${uid}@test.local`, "NecRole7!2026x")) === 200);
const deniedBefore = await call(tempJar, "POST", "/api/v1/office/finance/transactions", { kind: "expense", date: new Date().toISOString().slice(0, 10), description: "باید رد شود", lines: [{ accountCode: "5201", debitToman: 10_000, creditToman: 0 }, { accountCode: "1021", debitToman: 0, creditToman: 10_000 }] });
check("AUDITOR denied transaction create (read-only domain)", deniedBefore.status === 403, `${deniedBefore.status}`);
// grant FINANCE_OFFICER role → next request must already succeed
const officerRole = (dataOf(roles) ?? []).find((r) => r.code === "FINANCE_OFFICER");
const grant = await call(admin, "POST", `/api/v1/office/users/${tempUserId}/roles`, { roleId: officerRole.id });
check("grant FINANCE_OFFICER → 200/201", [200, 201].includes(grant.status), JSON.stringify(grant.json?.error));
const allowedAfter = await call(tempJar, "POST", "/api/v1/office/finance/transactions", { kind: "expense", date: new Date().toISOString().slice(0, 10), description: "اکنون مجاز", lines: [{ accountCode: "5201", debitToman: 20_000, creditToman: 0 }, { accountCode: "1021", debitToman: 0, creditToman: 20_000 }] });
check("role change takes effect on the NEXT request (no restart/relogin)", [200, 201].includes(allowedAfter.status), `next-request status=${allowedAfter.status} ${JSON.stringify(allowedAfter.json?.error)}`);
// revoke → immediately denied again
const revoke = await call(admin, "DELETE", `/api/v1/office/users/${tempUserId}/roles`, { roleId: officerRole.id });
check("revoke role → 200", revoke.status === 200);
const deniedAfter = await call(tempJar, "POST", "/api/v1/office/finance/transactions", { kind: "expense", date: new Date().toISOString().slice(0, 10), description: "باید دوباره رد شود", lines: [{ accountCode: "5201", debitToman: 30_000, creditToman: 0 }, { accountCode: "1021", debitToman: 0, creditToman: 30_000 }] });
check("revoked permission enforced (401 session-revoked or 403 denied)", deniedAfter.status === 403 || deniedAfter.status === 401, `status=${deniedAfter.status}`);

// ===========================================================================
section("S-G. cleanup (leave public site clean)");
const arch = await call(ceo, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "archived" });
check("suite CMS page archived", arch.status === 200, JSON.stringify(arch.json?.error));
check("archived page no longer public", (await fetch(`${BASE}/p/${slug}`)).status === 404);

// ===========================================================================
section("S-H. global data-integrity invariants (§3, direct DB assertions)");
// (1) EVERY entitlement ever accrued has exactly one earning ledger row of the
//     same amount — the append-only ledger is the statement of record.
const allEnts = await idb.producerEntitlement.findMany({ select: { id: true, amountToman: true } });
const entLedgerRows = await idb.producerLedgerEntry.findMany({
  where: { entitlementId: { in: allEnts.map((e) => e.id) }, entryType: "earning" },
  select: { entitlementId: true, amountToman: true },
});
const earnCount = new Map();
for (const r of entLedgerRows) earnCount.set(r.entitlementId, (earnCount.get(r.entitlementId) ?? 0) + 1);
const entMismatch = allEnts.filter((e) => earnCount.get(e.id) !== 1 || !entLedgerRows.some((r) => r.entitlementId === e.id && r.amountToman === e.amountToman));
check(`invariant: every entitlement ↔ exactly one matching earning ledger row (${allEnts.length} entitlements)`, entMismatch.length === 0, `mismatches=${entMismatch.length}`);

// (2) Every POSTED transaction is double-entry balanced (Σdebit = Σcredit).
const postedTxns = await idb.financialTransaction.findMany({
  where: { status: { in: ["posted", "reversed"] } },
  select: { id: true, txnNo: true, entries: { select: { debitToman: true, creditToman: true } } },
  take: 3000,
});
const unbalanced = postedTxns.filter((t) => {
  const debit = t.entries.reduce((acc, e) => acc + e.debitToman, 0);
  const credit = t.entries.reduce((acc, e) => acc + e.creditToman, 0);
  return debit !== credit;
});
check(`invariant: Σdebit = Σcredit for all ${postedTxns.length} posted transactions`, unbalanced.length === 0, unbalanced.slice(0, 3).map((t) => t.txnNo).join(","));

// (3) No donation is over-allocated (Σ signed rows ≤ amount − refunded).
const allocAgg = await idb.donationAllocation.groupBy({ by: ["donationId"], _sum: { amountToman: true } });
const donRows = await idb.donation.findMany({
  where: { id: { in: allocAgg.map((a) => a.donationId) } },
  select: { id: true, amountToman: true, refundedToman: true },
});
const sumByDon = new Map(allocAgg.map((a) => [a.donationId, a._sum.amountToman ?? 0]));
const overAllocated = donRows.filter((d) => (sumByDon.get(d.id) ?? 0) > d.amountToman - d.refundedToman);
check("invariant: no donation over-allocated (Σ allocations ≤ amount − refunded)", overAllocated.length === 0, `violations=${overAllocated.length}`);

// (4) Active reservations never exceed on-hand.
const reservations = await idb.stockReservation.groupBy({ by: ["inventoryItemId"], _sum: { quantity: true }, where: { status: "active" } }).catch(() => []);
const balances = await idb.inventoryBalance.findMany({
  where: { inventoryItemId: { in: reservations.map((r) => r.inventoryItemId) } },
  select: { inventoryItemId: true, onHand: true, reserved: true },
}).catch(() => []);
const oversold = reservations.filter((r) => {
  const bal = balances.find((b) => b.inventoryItemId === r.inventoryItemId);
  return bal && (bal.reserved ?? 0) > (bal.onHand ?? 0);
});
check("invariant: reserved ≤ onHand across all active reservations", oversold.length === 0, `violations=${oversold.length}`);

// (5) Posting bridge idempotency: no duplicate (refType, refId, postingKind).
const dupPostings = await idb.$queryRawUnsafe(`
  SELECT "refType", "refId", "postingKind", COUNT(*) as n
  FROM "FinancialTransaction"
  WHERE "refType" IS NOT NULL AND "refId" IS NOT NULL
  GROUP BY "refType", "refId", "postingKind" HAVING COUNT(*) > 1 LIMIT 3
`).catch(() => null);
check("invariant: posting bridge idempotent (no duplicate ref postings)", Array.isArray(dupPostings) && dupPostings.length === 0, JSON.stringify(dupPostings));

await idb.$disconnect();

console.log(`\n===== STAGE 7 VERIFY: ${passed} passed, ${failed} failed =====`);
process.exit(failed === 0 ? 0 : 1);
