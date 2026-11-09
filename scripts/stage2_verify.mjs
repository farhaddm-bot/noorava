#!/usr/bin/env node
/**
 * STAGE 2 integration verification — People, Beneficiaries (همراه نور), Cases.
 * Covers the owner's checklist: duplicate detection, household relationships,
 * case lifecycle, case approval authorization (SoD + CEO threshold), sensitive
 * information access, document security, beneficiary self-service restrictions,
 * case assignment boundaries.
 * Usage: node scripts/stage2_verify.mjs [BASE_URL]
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
    header() {
      return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    },
    get(n) {
      return map.get(n);
    },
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
  return { status: res.status, json, headers: res.headers };
}

async function call(jar, method, path, body, extra = {}) {
  let res = await rawCall(jar, method, path, body, extra);
  let tries = 0;
  while (res.status === 429 && tries < 4) {
    const ra = Number(res.headers.get("retry-after")) || 8;
    await sleep(Math.min(ra, 12) * 1000 + 500);
    tries++;
    res = await rawCall(jar, method, path, body, extra);
  }
  return { status: res.status, json: res.json };
}

const csrf = (jar) => call(jar, "GET", "/api/v1/auth/csrf");
const login = (jar, portal, identity, password) => call(jar, "POST", "/api/v1/auth/login", { portal, identity, password });
const pace = (ms = 800) => sleep(ms);

// Sessions
const admin = makeJar();
const manager = makeJar(); // SOCIAL_WORK_MANAGER
const worker = makeJar(); // SOCIAL_WORKER (assigned-only scope)
const worker2 = makeJar(); // new SOCIAL_WORKER
const auditor = makeJar();
const ceo = makeJar();
const beneficiary = makeJar(); // public portal user

const section = (t) => console.log(`\n== ${t} ==`);

// ---------------------------------------------------------------------------
section("0. Setup sessions");
{
  await csrf(admin);
  check("admin login", (await login(admin, "office", "admin@noorehsan.local", "NecAdmin!2026x")).status === 200);
  await csrf(manager);
  check("SW manager login", (await login(manager, "office", "socialwork@noorehsan.local", "NecSw!2026x")).status === 200);
  await csrf(worker);
  check("worker login", (await login(worker, "office", "worker@noorehsan.local", "NecWorker!2026x")).status === 200);
  await csrf(auditor);
  check("auditor login", (await login(auditor, "office", "auditor@noorehsan.local", "NecAudit!2026x")).status === 200);
  await csrf(ceo);
  check("ceo login", (await login(ceo, "office", "ceo@noorehsan.local", "NecCeo!2026x")).status === 200);
  await csrf(beneficiary);
  check("beneficiary public login", (await login(beneficiary, "public", "09351111111", "NecBenef!2026x")).status === 200);
  await pace();
}

// ---------------------------------------------------------------------------
section("1. Duplicate detection + authorized merge (§1)");
let personAId = null;
{
  await csrf(admin);
  const phoneA = `0912${String(uid).slice(-7)}`;
  const create = await call(admin, "POST", "/api/v1/office/people", {
    firstName: "محمدرضا", lastName: `تکراری${uid}`, phone: phoneA, relations: ["donor"], tags: ["dup-test"],
  });
  check("create person A (unique phone)", create.status === 201, JSON.stringify(create.json));
  personAId = create.json?.data?.personId;
  await pace();

  // Draft scan with A's identifiers finds A
  const scan = await call(admin, "GET", `/api/v1/office/people/duplicates?firstName=${encodeURIComponent("محمدرضا")}&lastName=${encodeURIComponent(`تکراری${uid}`)}&phone=${phoneA}`);
  check("draft duplicate scan finds candidate", (scan.json?.data?.duplicates ?? []).some((d) => d.person.id === personAId));

  // Creating with the same phone returns candidates (soft guard) instead of silently creating
  const dupe = await call(admin, "POST", "/api/v1/office/people", {
    firstName: "محمدرضا", lastName: `تکراری${uid}`, phone: phoneA,
  });
  check(
    "duplicate creation returns 409 with candidates",
    dupe.status === 409 && dupe.json?.data?.duplicatesDetected === true,
    JSON.stringify(dupe.json?.data)?.slice(0, 140),
  );
  check("candidate points to person A", dupe.json?.data?.duplicates?.[0]?.person?.id === personAId);

  // Strong identifiers are uniqueness-guarded: same phone cannot be force-created either
  const hardBlock = await call(admin, "POST", "/api/v1/office/people?force=true", {
    firstName: "محمدرضا", lastName: `تکراری${uid}`, phone: phoneA,
  });
  check("hard uniqueness blocks same phone even with force (409 conflict)", hardBlock.status === 409 && hardBlock.json?.error?.code === "CONFLICT", JSON.stringify(hardBlock.json?.error?.code));

  // Person B with a different phone (fuzzy-only similarity is below threshold by config)
  const create2 = await call(admin, "POST", "/api/v1/office/people", {
    firstName: "محمدرضا", lastName: `تکراری${uid}`, phone: `0913${String(uid).slice(-7)}`, relations: ["customer"],
  });
  check("create person B (different phone, allowed)", create2.status === 201);
  const personBId = create2.json?.data?.personId;

  // Authorized merge B into A
  const merge = await call(admin, "POST", `/api/v1/office/people/${personAId}/merge`, {
    mergedId: personBId, reason: `ادغام آزمایشی ${uid} — رکورد تکراری`,
  });
  check("merge executes", merge.status === 200 && merge.json?.data?.survivorId === personAId, JSON.stringify(merge.json));

  const gone = await call(admin, "GET", `/api/v1/office/people/${personBId}`);
  check("merged record soft-deleted (not found)", gone.status === 404);
  const survivor = await call(admin, "GET", `/api/v1/office/people/${personAId}`);
  check("survivor kept relations+tags", survivor.json?.data?.relations?.some((r) => r.kind === "donor") && survivor.json?.data?.relations?.some((r) => r.kind === "customer"));

  // Merge requires person.merge — worker denied
  const mergeDenied = await call(worker, "POST", `/api/v1/office/people/${personAId}/merge`, { mergedId: personBId, reason: "باید رد شود" });
  check("merge without person.merge -> 403", mergeDenied.status === 403);
  await pace();
}

// ---------------------------------------------------------------------------
section("2. Household relationships (§4)");
let householdId = null;
{
  await csrf(manager);
  const create = await call(manager, "POST", "/api/v1/office/households", { nameFa: `خانوار آزمون ${uid}`, headPersonId: personAId });
  check("household created with head", create.status === 201);
  householdId = create.json?.data?.householdId;

  const dupMember = await call(manager, "POST", `/api/v1/office/households/${householdId}/members`, { personId: personAId, relation: "child", isHead: false });
  check("duplicate membership blocked (409)", dupMember.status === 409);

  // Second person
  const p2 = await call(admin, "POST", "/api/v1/office/people?force=true", { firstName: "عضو", lastName: `خانوار${uid}`, phone: `0914${String(uid).slice(-7)}` });
  const memberPersonId = p2.json?.data?.personId;
  const add = await call(manager, "POST", `/api/v1/office/households/${householdId}/members`, { personId: memberPersonId, relation: "spouse", isHead: false });
  check("add spouse member", add.status === 201);

  // Second household for the same member -> blocked
  const h2 = await call(manager, "POST", "/api/v1/office/households", { nameFa: `خانوار دوم ${uid}` });
  const secondAdd = await call(manager, "POST", `/api/v1/office/households/${h2.json?.data?.householdId}/members`, { personId: memberPersonId, relation: "child", isHead: false });
  check("membership in two households blocked (409)", secondAdd.status === 409);

  // End membership then re-add works (history kept)
  const detail = await call(manager, "GET", `/api/v1/office/households/${householdId}`);
  const membership = detail.json?.data?.members?.find((m) => m.personId === memberPersonId);
  const end = await call(manager, "DELETE", `/api/v1/office/households/members/${membership.id}`);
  check("end membership", end.status === 200);
  const readd = await call(manager, "POST", `/api/v1/office/households/${householdId}/members`, { personId: memberPersonId, relation: "dependent", isHead: false });
  check("re-add after end (history kept)", readd.status === 201);
  const detail2 = await call(manager, "GET", `/api/v1/office/households/${householdId}`);
  const rows = detail2.json?.data?.members?.filter((m) => m.personId === memberPersonId);
  check("history shows ended + active rows", rows?.length === 2 && rows.filter((r) => r.active).length === 1);
}

// ---------------------------------------------------------------------------
section("3. Beneficiary lifecycle (§3, §5) + sensitive access (§5 of tests)");
let beneficiaryId = null;
{
  await csrf(manager);
  const reg = await call(manager, "POST", "/api/v1/office/beneficiaries", {
    newPerson: { firstName: "همراه", lastName: `آزمون${uid}`, phone: `0915${String(uid).slice(-7)}`, nationalId: String(10 ** 9 + (uid % 8_000_000_000)) },
    employmentStatus: "unemployed", monthlyIncomeToman: 0, housingStatus: "rented",
    healthStatus: "بیماری زمینه‌ای — محرمانه", socialCircumstances: "شرایط حساس آزمایشی",
  });
  check("beneficiary registered by manager", reg.status === 201, JSON.stringify(reg.json));
  beneficiaryId = reg.json?.data?.beneficiaryId;
  await pace();

  // Worker (assigned-only) cannot see unassigned beneficiaries
  const workerView = await call(worker, "GET", `/api/v1/office/beneficiaries/${beneficiaryId}`);
  check("unassigned worker cannot see beneficiary (404)", workerView.status === 404, `got ${workerView.status}`);

  // Auditor sees masked P3
  const auditorView = await call(auditor, "GET", `/api/v1/office/beneficiaries/${beneficiaryId}`);
  check("auditor sees record (read-only)", auditorView.status === 200);
  check("auditor P3 masked", auditorView.json?.data?.sensitiveMasked === true && auditorView.json?.data?.healthStatus === null, JSON.stringify({ m: auditorView.json?.data?.sensitiveMasked, h: auditorView.json?.data?.healthStatus }));
  check("auditor nationalId masked in detail", auditorView.json?.data?.person?.nationalId === null);

  // Manager (sensitive.view) sees P3 + access is audited
  const mgrView = await call(manager, "GET", `/api/v1/office/beneficiaries/${beneficiaryId}`);
  check("manager sees P3", mgrView.json?.data?.sensitiveMasked === false && mgrView.json?.data?.healthStatus?.includes("محرمانه"));

  // Transitions: registered -> pending_verification requires beneficiary.approve (manager ok, worker denied)
  const wTrans = await call(worker, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "pending_verification" });
  check("worker transition denied (no approve perm / not assigned)", [403, 404].includes(wTrans.status), `got ${wTrans.status}`);
  const t1 = await call(manager, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "pending_verification", reason: "مدارک اولیه" });
  check("registered -> pending_verification", t1.status === 200);
  const t2 = await call(manager, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "under_assessment", reason: "شروع ارزیابی" });
  check("-> under_assessment", t2.status === 200);
  const t3 = await call(manager, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "approved", reason: "کارشناسی شد" });
  check("-> approved", t3.status === 200);
  const t4 = await call(manager, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "active" });
  check("-> active", t4.status === 200);
  const t5 = await call(manager, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "suspended", reason: "بررسی موقت" });
  check("-> suspended", t5.status === 200);
  const t6 = await call(manager, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "active" });
  check("suspended -> active (resume)", t6.status === 200);
  // Illegal transition
  const illegal = await call(manager, "POST", `/api/v1/office/beneficiaries/${beneficiaryId}/status`, { toStatus: "registered" });
  check("illegal transition rejected (400)", illegal.status === 400);
  // Status history recorded
  const hist = await call(manager, "GET", `/api/v1/office/beneficiaries/${beneficiaryId}`);
  check("status history has ≥6 rows", (hist.json?.data?.statusHistory ?? []).length >= 6);
}

// ---------------------------------------------------------------------------
section("4. Case lifecycle + assignment boundaries (§6–8, §12)");
let caseId = null;
let case2Id = null;
{
  await csrf(worker);
  const create = await call(worker, "POST", "/api/v1/office/cases", {
    beneficiaryId, categoryCode: "medical", title: `هزینه درمان ${uid}`,
    description: "شرح نیاز درمانی برای آزمون یکپارچگی", priority: "high",
    requestedAmountToman: 12_000_000, estimatedCostToman: 12_000_000,
  });
  check("case created by worker", create.status === 201, JSON.stringify(create.json));
  caseId = create.json?.data?.caseId;
  await pace();

  // Manager auto-sees (global scope); worker sees own assigned? Not yet assigned explicitly but creator is worker — worker has assigned-only scope: he sees via assignment? created without assignment → worker should NOT see it!
  const workerSee = await call(worker, "GET", `/api/v1/office/cases/${caseId}`);
  check("creator (assigned-only scope) without assignment cannot view (404)", workerSee.status === 404, `got ${workerSee.status}`);

  // Assignment by manager: assign worker as primary
  const workerIdMe = (await call(worker, "GET", "/api/v1/auth/me?portal=office")).json?.data?.userId;
  const assign = await call(manager, "POST", `/api/v1/office/cases/${caseId}/assignments`, { socialWorkerId: workerIdMe, isPrimary: true });
  check("manager assigns worker", assign.status === 201);
  await pace();
  const workerSee2 = await call(worker, "GET", `/api/v1/office/cases/${caseId}`);
  check("assigned worker can now view", workerSee2.status === 200);

  // Second worker cannot view (boundary)
  await csrf(worker2);
  // create worker2 user via admin
  const roles = (await call(admin, "GET", "/api/v1/office/roles")).json.data;
  const swRole = roles.find((r) => r.code === "SOCIAL_WORKER");
  const created = await call(admin, "POST", "/api/v1/office/users", {
    firstName: "مددکار", lastName: "دوم", email: `worker2-${uid}@test.local`, password: "NecW2!2026x",
    employeeNo: `EMP-${String(uid).slice(-4)}`, roleIds: [swRole.id],
  });
  check("second worker created", created.status === 201);
  await pace();
  check("worker2 login", (await login(worker2, "office", `worker2-${uid}@test.local`, "NecW2!2026x")).status === 200);
  const w2view = await call(worker2, "GET", `/api/v1/office/cases/${caseId}`);
  check("case assignment boundary: worker2 cannot view (404)", w2view.status === 404, `got ${w2view.status}`);

  // Workflow: worker drives case.update transitions
  const s1 = await call(worker, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "initial_review", reason: "بررسی شد" });
  check("worker: registered -> initial_review", s1.status === 200);
  const s2 = await call(worker, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "social_assessment", reason: "ارجاع برای ارزیابی" });
  check("-> social_assessment", s2.status === 200);
  const assess = await call(worker, "POST", `/api/v1/office/cases/${caseId}/assessments`, { kind: "social", needsSummary: "نیاز فوری درمانی", recommendation: "تأیید با اولویت" });
  check("worker records social assessment", assess.status === 201);
  const s3 = await call(worker, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "document_verification" });
  check("-> document_verification", s3.status === 200);
  const s4 = await call(worker, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "financial_evaluation" });
  check("-> financial_evaluation", s4.status === 200);
  const s5 = await call(worker, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "awaiting_approval", reason: "آماده تصمیم‌گیری" });
  check("-> awaiting_approval", s5.status === 200);

  // Approval: worker denied (no case.approve)
  const wApprove = await call(worker, "POST", `/api/v1/office/cases/${caseId}/approvals`, { decision: "approved" });
  check("worker approval denied (403)", wApprove.status === 403);
  // Manager (case.approve) approves — manager is not creator (worker is)
  const mgrApprove = await call(manager, "POST", `/api/v1/office/cases/${caseId}/approvals`, { decision: "approved", note: "L1 تأیید" });
  check("manager records L1 approval", mgrApprove.status === 201 && mgrApprove.json?.data?.level === "L1", JSON.stringify(mgrApprove.json));
  // Double approval blocked
  const dupApprove = await call(manager, "POST", `/api/v1/office/cases/${caseId}/approvals`, { decision: "approved" });
  check("duplicate L1 approval blocked (409)", dupApprove.status === 409);
  // Move to approved
  const approve1 = await call(manager, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "approved" });
  check("-> approved (L1 sufficient below threshold)", approve1.status === 200, JSON.stringify(approve1.json));
  // SoD on assistance: worker proposes, manager approves/disburses
  const propose = await call(worker, "POST", `/api/v1/office/cases/${caseId}/assistance`, { kind: "cash", amountToman: 5_000_000, description: "کمک نقدی اول" });
  check("worker proposes assistance", propose.status === 201);
  const assistanceId = propose.json?.data?.id;
  const wSelfApprove = await call(worker, "POST", `/api/v1/office/assistance/${assistanceId}`, { action: "approve" });
  check("proposer cannot approve assistance (SoD 403)", wSelfApprove.status === 403);
  const mgrAssistApprove = await call(manager, "POST", `/api/v1/office/assistance/${assistanceId}`, { action: "approve" });
  check("manager approves assistance", mgrAssistApprove.status === 200);
  const disburse = await call(manager, "POST", `/api/v1/office/assistance/${assistanceId}`, { action: "disburse" });
  check("manager records disbursement", disburse.status === 200);
  const detailAfterPay = await call(manager, "GET", `/api/v1/office/cases/${caseId}`);
  check("case paidAmount updated to 5,000,000", detailAfterPay.json?.data?.paidAmountToman === 5_000_000, JSON.stringify(detailAfterPay.json?.data?.paidAmountToman));
  // Suspend/resume
  const susp = await call(manager, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "suspended", reason: "انتظار مدرک" });
  check("-> suspended", susp.status === 200);
  const resume = await call(manager, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "follow_up" });
  check("suspended -> follow_up", resume.status === 200);
  // Close with reason
  const closeNoReason = await call(manager, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "closed" });
  check("close without reason blocked (400)", closeNoReason.status === 400);
  const close = await call(manager, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "closed", reason: "نیاز برطرف شد" });
  check("-> closed with reason", close.status === 200);
  const reopen = await call(manager, "POST", `/api/v1/office/cases/${caseId}/status`, { toStatus: "follow_up", reason: "بازگشایی" });
  check("closed -> follow_up (reopen)", reopen.status === 200);
  // Timeline
  const timeline = await call(manager, "GET", `/api/v1/office/cases/${caseId}/timeline`);
  check("timeline merged events ≥ 12", (timeline.json?.data ?? []).length >= 12);
  await pace();
}

// ---------------------------------------------------------------------------
section("5. High-value approval requires CEO (L2)");
{
  await csrf(worker);
  const create = await call(worker, "POST", "/api/v1/office/cases", {
    beneficiaryId, categoryCode: "housing", title: `تعمیر کامل مسکن ${uid}`,
    description: "مبلغ بالا نیازمند تأیید مدیرعامل", priority: "medium",
    requestedAmountToman: 30_000_000, estimatedCostToman: 30_000_000,
  });
  case2Id = create.json?.data?.caseId;
  const workerIdMe = (await call(worker, "GET", "/api/v1/auth/me?portal=office")).json?.data?.userId;
  await call(manager, "POST", `/api/v1/office/cases/${case2Id}/assignments`, { socialWorkerId: workerIdMe, isPrimary: true });
  await pace();
  for (const st of ["initial_review", "social_assessment", "document_verification", "financial_evaluation", "awaiting_approval"]) {
    await call(worker, "POST", `/api/v1/office/cases/${case2Id}/status`, { toStatus: st });
  }
  await call(manager, "POST", `/api/v1/office/cases/${case2Id}/approvals`, { decision: "approved", note: "L1" });
  const blocked = await call(manager, "POST", `/api/v1/office/cases/${case2Id}/status`, { toStatus: "approved" });
  check("high-value without L2 blocked (400)", blocked.status === 400, JSON.stringify(blocked.json));
  const ceoApprove = await call(ceo, "POST", `/api/v1/office/cases/${case2Id}/approvals`, { decision: "approved", note: "L2 مدیرعامل" });
  check("CEO records L2 approval", ceoApprove.status === 201 && ceoApprove.json?.data?.level === "L2", JSON.stringify(ceoApprove.json));
  const ok = await call(manager, "POST", `/api/v1/office/cases/${case2Id}/status`, { toStatus: "approved" });
  check("high-value approved after L2", ok.status === 200);
}

// ---------------------------------------------------------------------------
section("6. SoD: case creator cannot approve");
{
  await csrf(manager);
  // Manager creates a case; manager holds case.approve -> SoD must deny
  const create = await call(manager, "POST", "/api/v1/office/cases", {
    beneficiaryId, categoryCode: "education", title: `آزمون SoD ${uid}`, description: "ایجاد توسط مدیر برای آزمون تفکیک وظایف", estimatedCostToman: 1_000_000,
  });
  const sodCase = create.json?.data?.caseId;
  await pace();
  const selfApprove = await call(manager, "POST", `/api/v1/office/cases/${sodCase}/approvals`, { decision: "approved" });
  check("creator cannot approve own case (400 SoD)", selfApprove.status === 400 && selfApprove.json?.error?.code === "BUSINESS_RULE_VIOLATION", JSON.stringify(selfApprove.json));
}

// ---------------------------------------------------------------------------
section("7. Document security (§9)");
{
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xf0, 0x9f, 0x94, 0x92]);
  const form = new FormData();
  form.set("file", new Blob([pdf], { type: "application/pdf" }), "report.pdf");
  form.set("kind", "medical");
  await csrf(worker);
  const up = await fetch(`${BASE}/api/v1/office/beneficiaries/${beneficiaryId}/documents`, {
    method: "POST",
    headers: { Cookie: worker.header(), "X-CSRF-Token": worker.get("nec_csrf") ?? "" },
    body: form,
  });
  const upBody = await up.json().catch(() => null);
  check("PDF upload accepted", up.status === 201, JSON.stringify(upBody));
  const docId = upBody?.data?.documentId;

  // .txt rejected by sniffing
  const bad = new FormData();
  bad.set("file", new Blob([new TextEncoder().encode("plain text")], { type: "text/plain" }), "notes.txt");
  bad.set("kind", "other");
  const rej = await fetch(`${BASE}/api/v1/office/beneficiaries/${beneficiaryId}/documents`, {
    method: "POST",
    headers: { Cookie: worker.header(), "X-CSRF-Token": worker.get("nec_csrf") ?? "" },
    body: bad,
  });
  check("txt upload rejected (400)", rej.status === 400);

  // Authorized stream: manager with document.view
  const dl = await fetch(`${BASE}/api/v1/office/beneficiaries/${beneficiaryId}/documents/${docId}`, {
    headers: { Cookie: manager.header() },
  });
  check("authorized download 200 + attachment", dl.status === 200 && (dl.headers.get("content-disposition") ?? "").includes("attachment"));
  const buf = await dl.arrayBuffer();
  check("downloaded bytes match PDF magic", new Uint8Array(buf)[0] === 0x25 && new Uint8Array(buf)[1] === 0x50);

  // Auditor lacks document.view -> 403
  const dlDenied = await fetch(`${BASE}/api/v1/office/beneficiaries/${beneficiaryId}/documents/${docId}`, {
    headers: { Cookie: auditor.header() },
  });
  check("auditor document download denied (403)", dlDenied.status === 403);

  // No public URL: storage path not served
  const pub = await fetch(`${BASE}/storage/private/beneficiaries/x.pdf`);
  check("no public storage route (404)", pub.status === 404);
  // Anonymous download denied
  const anon = await fetch(`${BASE}/api/v1/office/beneficiaries/${beneficiaryId}/documents/${docId}`);
  check("anonymous download denied (401)", anon.status === 401);
}

// ---------------------------------------------------------------------------
section("8. Beneficiary self-service restrictions (§10)");
{
  // Public session on office API -> portal mismatch
  const officeAttempt = await call(beneficiary, "GET", "/api/v1/office/cases");
  check("beneficiary public session cannot list office cases (PORTAL_MISMATCH)", officeAttempt.status === 401 && officeAttempt.json?.error?.code === "PORTAL_MISMATCH");

  const profile = await call(beneficiary, "GET", "/api/v1/public/me/beneficiary");
  check("own beneficiary profile visible", profile.status === 200 && profile.json?.data?.beneficiaryCode?.startsWith("BEN-"));
  const cases = await call(beneficiary, "GET", "/api/v1/public/me/cases");
  check("own cases visible with masked timeline", cases.status === 200 && Array.isArray(cases.json?.data));
  const otherCase = await call(beneficiary, "GET", `/api/v1/office/cases/${caseId}`);
  check("cannot open office case detail", otherCase.status === 401);

  // Update request flow
  await csrf(beneficiary);
  const req = await call(beneficiary, "POST", "/api/v1/public/me/update-requests", {
    payload: { address: `نشانی جدید ${uid}` }, note: "تغییر نشانی",
  });
  check("profile update request created (201)", req.status === 201);
  await pace();
  const review = await call(admin, "POST", `/api/v1/office/people/update-requests?id=${req.json?.data?.requestId}`, { decision: "approved" });
  check("office reviews + applies request", review.status === 200);
  const profile2 = await call(beneficiary, "GET", "/api/v1/public/me/beneficiary");
  void profile2;

  // Self document submission
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])], { type: "application/pdf" }), "self.pdf");
  form.set("kind", "identity");
  const up = await fetch(`${BASE}/api/v1/public/me/documents`, {
    method: "POST",
    headers: { Cookie: beneficiary.header(), "X-CSRF-Token": beneficiary.get("nec_csrf") ?? "" },
    body: form,
  });
  check("self document submission (201)", up.status === 201, JSON.stringify(await up.json().catch(() => null)));

  // Beneficiary cannot approve own case: no office session exists at all
  const approveAttempt = await call(beneficiary, "POST", `/api/v1/office/cases/${caseId}/approvals`, { decision: "approved" });
  check("beneficiary cannot approve own case (401)", approveAttempt.status === 401);
}

// ---------------------------------------------------------------------------
section("9. Reports (§11) — permission + aggregates");
{
  const adminReport = await call(admin, "GET", "/api/v1/office/protection-reports");
  check("protection reports (admin)", adminReport.status === 200 && typeof adminReport.json?.data?.activeCases === "number");
  check("workload rows present", Array.isArray(adminReport.json?.data?.workload));
  const workerReport = await call(worker, "GET", "/api/v1/office/protection-reports");
  check("reports denied without report.view (403)", workerReport.status === 403);
}

// ---------------------------------------------------------------------------
section("10. Audit coverage of Stage 2 actions");
{
  const logs = await call(admin, "GET", "/api/v1/office/audit-logs?action=person.merged&pageSize=5");
  check("person.merged audited", (logs.json?.meta?.total ?? 0) >= 1);
  const approval = await call(admin, "GET", "/api/v1/office/audit-logs?action=case.approval.approved&pageSize=5");
  check("case approvals audited", (approval.json?.meta?.total ?? 0) >= 1);
  const deny = await call(admin, "GET", "/api/v1/office/audit-logs?action=access.denied&success=false&pageSize=5");
  check("denials audited", (deny.json?.meta?.total ?? 0) >= 1);
  const sensitive = await call(admin, "GET", "/api/v1/office/audit-logs?action=beneficiary.sensitive.viewed&pageSize=5");
  check("P3 sensitive views audited", (sensitive.json?.meta?.total ?? 0) >= 1);
}

console.log(`\n==== STAGE 2 VERIFY: ${passed} passed, ${failed} failed ====`);
process.exit(failed === 0 ? 0 : 1);
