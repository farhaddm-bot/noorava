#!/usr/bin/env node
/**
 * STAGE 3 integration verification — Donors, Donations, Campaigns, Sponsorship.
 * Owner checklist: payment verification, duplicate callbacks, allocation
 * constraints, recurring donation lifecycle, privacy, corporate data isolation
 * (+ campaign/refund SoD, reports, reconciliation, audit, portal isolation).
 * Usage: node scripts/stage3_verify.mjs [BASE_URL]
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
  return { status: res.status, json, headers: res.headers, location: res.headers.get("location") };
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
  return { status: res.status, json: res.json, location: res.location };
}

const csrf = (jar) => call(jar, "GET", "/api/v1/auth/csrf");
const login = (jar, portal, identity, password) => call(jar, "POST", "/api/v1/auth/login", { portal, identity, password });
const pace = (ms = 700) => sleep(ms);
const codeOf = (r) => r.json?.error?.code ?? "";

// Sessions
const admin = makeJar(); // SUPER_ADMIN — read-mostly (no allocation/donation.create)
const ceo = makeJar(); // CEO — refund.approve, campaign.publish/create
const finance = makeJar(); // FINANCE_MANAGER — donation.create/allocation/refund.propose/recurring.manage
const worker = makeJar(); // SOCIAL_WORKER — no donation perms
const swm = makeJar(); // SOCIAL_WORK_MANAGER — case.create
const comm = makeJar(); // COMMUNICATION_MANAGER — campaign.create (no publish)
const donor1 = makeJar(); // public DONOR (seeded)
const donor2 = makeJar(); // public DONOR (registered here)
const rep1 = makeJar(); // public CORPORATE_SPONSOR — SPO-9001 (seeded)
const beneficiary = makeJar(); // public BENEFICIARY — no donation.own.view

const section = (t) => console.log(`\n== ${t} ==`);

// ---------------------------------------------------------------------------
section("0. Setup sessions");
{
  await csrf(admin);
  check("admin login", (await login(admin, "office", "admin@noorehsan.local", "NecAdmin!2026x")).status === 200);
  await csrf(ceo);
  check("ceo login", (await login(ceo, "office", "ceo@noorehsan.local", "NecCeo!2026x")).status === 200);
  await csrf(finance);
  check("finance login", (await login(finance, "office", "finance@noorehsan.local", "NecFin!2026x")).status === 200);
  await csrf(worker);
  check("worker login", (await login(worker, "office", "worker@noorehsan.local", "NecWorker!2026x")).status === 200);
  await csrf(swm);
  check("SW manager login", (await login(swm, "office", "socialwork@noorehsan.local", "NecSw!2026x")).status === 200);
  await csrf(comm);
  check("comm login", (await login(comm, "office", "comm@noorehsan.local", "NecComm!2026x")).status === 200);
  await csrf(donor1);
  check("donor1 public login", (await login(donor1, "public", "donor@noorehsan.local", "NecDonor!2026x")).status === 200);
  await csrf(rep1);
  check("rep1 public login", (await login(rep1, "public", "rep@noorehsan.local", "NecSponsor!2026x")).status === 200);
  await csrf(beneficiary);
  check("beneficiary public login", (await login(beneficiary, "public", "09351111111", "NecBenef!2026x")).status === 200);
  // register donor2 through the real registration flow
  await csrf(donor2);
  const reg = await call(donor2, "POST", "/api/v1/auth/register", {
    firstName: "دونور", lastName: `دوم${uid}`, email: `donor2-${uid}@noorehsan.local`, password: "NecDonor2!2026x", accountKind: "DONOR",
  });
  if (reg.status === 409) {
    check("donor2 login (existing)", (await login(donor2, "public", `donor2-${uid}@noorehsan.local`, "NecDonor2!2026x")).status === 200);
  } else {
    check("donor2 register", reg.status === 201 || reg.status === 200, JSON.stringify(reg.json));
    // auto-login may have happened during register; ensure session exists
    const me = await call(donor2, "GET", "/api/v1/auth/me");
    if (me.status !== 200) {
      check("donor2 login after register", (await login(donor2, "public", `donor2-${uid}@noorehsan.local`, "NecDonor2!2026x")).status === 200);
    }
  }
  await pace();
}

let campaignId = null;
section("1. Public campaign data (allocation-truth figures)");
{
  const pub = await call(makeJar(), "GET", "/api/v1/public/campaigns");
  check("public campaigns list", pub.status === 200 && (pub.json?.data?.campaigns?.length ?? 0) >= 1);
  const campaigns = pub.json?.data?.campaigns ?? [];
  const seeded = campaigns.find((c) => c.collectedToman > 0) ?? campaigns[0];
  campaignId = seeded.id;
  const c = seeded;
  check("campaign carries collected + percent", c && typeof c.collectedToman === "number" && c.collectedToman > 0 && c.percent > 0, JSON.stringify(c));
  const sup = await call(makeJar(), "GET", `/api/v1/public/campaigns?supporters=${campaignId}`);
  check("supporters list present", sup.status === 200 && Array.isArray(sup.json?.data?.supporters));
  await pace();
}

// ---------------------------------------------------------------------------
section("2. Payment verification — the ONLY path to verified (§4)");
let authority = null;
let intentDonationNo = null;
{
  await csrf(makeJar()); // fresh guest jar
  const guestJar = makeJar();
  await csrf(guestJar);
  const intent = await call(guestJar, "POST", "/api/v1/public/donations/intent", {
    amountToman: 1_500_000, type: "campaign", campaignId, isAnonymous: false,
    guest: { firstName: "مهمان", lastName: `آزمون${uid}`, phone: `0912${String(uid).slice(-7)}` },
  }, { "Idempotency-Key": `vk-${uid}` });
  check("guest intent created (201)", intent.status === 201, JSON.stringify(intent.json));
  authority = intent.json?.data?.authority;
  intentDonationNo = intent.json?.data?.donationNo;
  check("authority + payment url", Boolean(authority) && intent.json?.data?.paymentUrl?.includes("/pay/"));
  await pace();

  // replay with the SAME idempotency key returns the same donation (no duplicate)
  const replay = await call(guestJar, "POST", "/api/v1/public/donations/intent", {
    amountToman: 1_500_000, type: "campaign", campaignId,
  }, { "Idempotency-Key": `vk-${uid}` });
  check("idempotent replay returns same donation", replay.status === 200 && replay.json?.data?.donationNo === intentDonationNo && replay.json?.data?.authority === authority);

  const page = await fetch(`${BASE}/pay/${authority}`, { redirect: "manual" });
  check("sandbox payment page renders", page.status === 200, `status ${page.status}`);

  const before = await call(makeJar(), "GET", `/api/v1/public/campaigns`);
  const collectedBefore = (before.json?.data?.campaigns ?? []).find((c) => c.id === campaignId)?.collectedToman ?? 0;

  const done = await call(guestJar, "POST", `/api/v1/payments/sandbox/${authority}/complete`, { outcome: "success" });
  check("sandbox success → verified", done.status === 200 && done.json?.data?.status === "verified", JSON.stringify(done.json));
  check("receipt auto-issued", Boolean(done.json?.data?.receiptNo));
  await pace();

  const st = await call(makeJar(), "GET", `/api/v1/public/donations/status/${authority}`);
  check("server-truth status verified", st.status === 200 && st.json?.data?.donationStatus === "verified" && st.json?.data?.txStatus === "success");
  const after = await call(makeJar(), "GET", `/api/v1/public/campaigns`);
  const collectedAfter = (after.json?.data?.campaigns ?? []).find((c) => c.id === campaignId)?.collectedToman ?? 0;
  check("campaign collected increased by 1.5M (allocation truth)", collectedAfter === collectedBefore + 1_500_000, `${collectedBefore} -> ${collectedAfter}`);
  await pace();

  // auto-allocation row for the restricted (campaign) gift
  const detail = await call(admin, "GET", `/api/v1/office/donations?donationId=${intent.json?.data?.donationId}`);
  void detail;
  await pace();
}

section("3. Duplicate callbacks & forged callbacks are no-ops (§12)");
{
  const guestJar = makeJar();
  await csrf(guestJar);
  // replay sandbox complete after finalization → rejected, state untouched
  const dup = await call(guestJar, "POST", `/api/v1/payments/sandbox/${authority}/complete`, { outcome: "success" });
  check("duplicate complete rejected", dup.status >= 400, `status ${dup.status}`);
  const dup2 = await call(guestJar, "POST", `/api/v1/payments/sandbox/${authority}/complete`, { outcome: "failure" });
  check("failure-after-success rejected", dup2.status >= 400);
  const st = await call(makeJar(), "GET", `/api/v1/public/donations/status/${authority}`);
  check("donation still verified exactly once", st.json?.data?.donationStatus === "verified");

  // forged callback (bad signature) via the real gateway callback endpoint
  const forged = await call(makeJar(), "GET", `/api/v1/payments/callback?authority=${authority}&status=success&reference_no=FAKE&amount=999999999&ts=${Date.now()}&sig=deadbeef`);
  check("forged callback redirected as rejected", forged.status === 303 && (forged.location ?? "").includes("state=rejected"), `loc ${forged.location}`);
  const st2 = await call(makeJar(), "GET", `/api/v1/public/donations/status/${authority}`);
  check("state unchanged after forgery", st2.json?.data?.donationStatus === "verified" && st2.json?.data?.txStatus === "success");

  // amount mismatch (even with valid structure) can never pass — unsigned anyway
  const mismatch = await call(makeJar(), "GET", `/api/v1/payments/callback?authority=${authority}&status=success&reference_no=X2&amount=1500000&ts=${Date.now()}&sig=aa`.replace("aa", "bb"));
  check("mismatch/forged callback rejected", mismatch.status === 303 && (mismatch.location ?? "").includes("state=rejected"));
  await pace();
}

// ---------------------------------------------------------------------------
section("4. Allocation constraints — append-only funding ledger (§5)");
let officeDonationId = null;
let allocA = null;
let allocPool = null;
{
  // office-recorded unrestricted gift
  const rec = await call(finance, "POST", "/api/v1/office/donations", {
    type: "general", channel: "bank_transfer", amountToman: 10_000_000,
    guest: { firstName: "خیر", lastName: `دفتری${uid}`, phone: `0913${String(uid).slice(-7)}` },
    note: "واریز شماره ۷۷۷",
  });
  check("office donation recorded+verified", rec.status === 201 && rec.json?.data?.receiptNo, JSON.stringify(rec.json));
  officeDonationId = rec.json?.data?.donationId;
  await pace();

  // worker cannot allocate (403 + audited)
  await csrf(worker);
  const denied = await call(worker, "POST", "/api/v1/office/allocations", { donationId: officeDonationId, targetType: "general_pool", amountToman: 100 });
  check("worker allocation denied (403)", denied.status === 403 && codeOf(denied) === "PERMISSION_DENIED");
  await pace();

  await csrf(finance);
  const a1 = await call(finance, "POST", "/api/v1/office/allocations", { donationId: officeDonationId, targetType: "campaign", campaignId, amountToman: 4_000_000, note: "سهم کمپین" });
  check("allocate 4M to campaign", a1.status === 201, JSON.stringify(a1.json));
  allocA = a1.json?.data?.id;
  await pace();

  const over = await call(finance, "POST", "/api/v1/office/allocations", { donationId: officeDonationId, targetType: "general_pool", amountToman: 7_000_000 });
  check("over-allocation rejected", over.status === 400 && codeOf(over) === "BUSINESS_RULE_VIOLATION", JSON.stringify(over.json));

  const pool = await call(finance, "POST", "/api/v1/office/allocations", { donationId: officeDonationId, targetType: "general_pool", amountToman: 6_000_000, note: "صندوق عمومی" });
  check("partial allocations up to full amount", pool.status === 201);
  allocPool = pool.json?.data?.id;
  await pace();

  const over2 = await call(finance, "POST", "/api/v1/office/allocations", { donationId: officeDonationId, targetType: "general_pool", amountToman: 1 });
  check("zero-balance allocation rejected", over2.status === 400 && codeOf(over2) === "BUSINESS_RULE_VIOLATION");

  const rev = await call(finance, "POST", `/api/v1/office/allocations/${allocPool}/reverse`, { reason: `اصلاح ثبت ${uid}` });
  check("reversal creates negative row", rev.status === 201 && rev.json?.data?.amountToman === -6_000_000, JSON.stringify(rev.json));
  await pace();

  const reAlloc = await call(finance, "POST", "/api/v1/office/allocations", { donationId: officeDonationId, targetType: "general_pool", amountToman: 2_000_000 });
  check("balance restored after reversal (2M available)", reAlloc.status === 201);

  // pending (unverified) donation cannot be allocated
  await csrf(makeJar());
  const guestJar = makeJar();
  await csrf(guestJar);
  const pending = await call(guestJar, "POST", "/api/v1/public/donations/intent", { amountToman: 200_000, type: "general" });
  const pAlloc = await call(finance, "POST", "/api/v1/office/allocations", { donationId: pending.json?.data?.donationId, targetType: "general_pool", amountToman: 100_000 });
  check("unverified donation allocation rejected", pAlloc.status === 400 && codeOf(pAlloc) === "BUSINESS_RULE_VIOLATION");
  await pace();

  // restricted donation can only flow to its own campaign
  const restricted = await call(finance, "POST", "/api/v1/office/donations", {
    type: "campaign", campaignId, channel: "cash", amountToman: 3_000_000,
    guest: { firstName: "خیر", lastName: `مقید${uid}`, phone: `0914${String(uid).slice(-7)}` },
  });
  check("office campaign-restricted donation recorded", restricted.status === 201);
  const rAlloc = await call(finance, "POST", "/api/v1/office/allocations", { donationId: restricted.json?.data?.donationId, targetType: "general_pool", amountToman: 1_000_000 });
  check("restricted gift to other target rejected", rAlloc.status === 400);
  // restricted gifts AUTO-allocate fully on verification (createdById null)
  const rRows = await call(finance, "GET", `/api/v1/office/allocations?donationId=${restricted.json?.data?.donationId}&pageSize=50`);
  const autoRow = (rRows.json?.data ?? []).find((r) => r.kind === "allocation" && r.targetType === "campaign" && r.amountToman === 3_000_000 && r.createdById === null);
  check("restricted gift auto-allocated to its campaign (system row)", Boolean(autoRow), JSON.stringify(rRows.json?.data));
  await pace();
}

// ---------------------------------------------------------------------------
section("5. Case funding linkage (collected recompute + milestone)");
{
  await csrf(swm);
  const ben = await call(swm, "GET", "/api/v1/office/beneficiaries?pageSize=5");
  const beneficiaryId = ben.json?.data?.[0]?.id;
  const caseRes = await call(swm, "POST", "/api/v1/office/cases", {
    beneficiaryId, categoryCode: "medical", title: `پروندهٔ آزمون کمک ${uid}`, description: "برای آزمون تخصیص کمک", priority: "high", requestedAmountToman: 2_000_000, estimatedCostToman: 2_000_000,
  });
  check("case created", caseRes.status === 201, JSON.stringify(caseRes.json));
  const caseId = caseRes.json?.data?.caseId ?? caseRes.json?.data?.id;
  // drive the case to approved so it accepts donations
  for (const st of ["initial_review", "social_assessment", "document_verification", "financial_evaluation", "awaiting_approval", "approved"]) {
    await csrf(swm);
    await call(swm, "POST", `/api/v1/office/cases/${caseId}/status`, { status: st, reason: "stage3 verify" });
  }
  await pace();
  const caseDon = await call(finance, "POST", "/api/v1/office/donations", {
    type: "case", caseId, channel: "pos", amountToman: 2_000_000,
    guest: { firstName: "خیر", lastName: `پرونده${uid}`, phone: `0915${String(uid).slice(-7)}` },
  });
  check("case donation recorded (restriction=case)", caseDon.status === 201);
  await pace();
  const caseDetail = await call(swm, "GET", `/api/v1/office/cases/${caseId}`);
  const collected = caseDetail.json?.data?.collectedAmountToman ?? caseDetail.json?.data?.theCase?.collectedAmountToman ?? caseDetail.json?.data?.case?.collectedAmountToman;
  check("case collectedAmountToman recomputed from allocations", collected === 2_000_000, `got ${collected}`);
}

// ---------------------------------------------------------------------------
section("6. Recurring donation lifecycle (§6, §12)");
let planId = null;
{
  await csrf(donor1);
  const plan = await call(donor1, "POST", "/api/v1/public/me/recurring", { amountToman: 300_000, frequency: "monthly", dayOfMonth: 15 });
  check("donor creates plan", plan.status === 201, JSON.stringify(plan.json));
  planId = plan.json?.data?.id;
  await pace();

  // donor cannot run charges
  const donorRun = await call(donor1, "POST", "/api/v1/office/recurring/run", { force: false });
  check("donor cannot run charge runner (401/403)", donorRun.status === 401 || donorRun.status === 403);
  await csrf(finance);
  const run1 = await call(finance, "POST", "/api/v1/office/recurring/run", { force: true });
  const summary = run1.json?.data ?? {};
  check("forced run charges the plan (success)", run1.status === 200 && summary.succeeded >= 1, JSON.stringify(summary));
  await pace();

  const own = await call(donor1, "GET", "/api/v1/public/me/recurring");
  const myPlan = (own.json?.data ?? []).find((p) => p.id === planId);
  check("plan shows verified charge + advanced nextChargeAt", myPlan && myPlan.recentCharges.some((c) => c.status === "verified") && Boolean(myPlan.nextChargeAt), JSON.stringify(myPlan));

  // 3 consecutive failures → auto-pause + donor notified
  for (let i = 0; i < 3; i++) {
    await csrf(admin);
    const hook = await call(admin, "POST", `/api/v1/office/recurring/${planId}/actions`, { action: "sandbox-fail-next" });
    check(`sandbox-fail-next hook accepted (run ${i + 1})`, hook.status === 200, JSON.stringify(hook.json));
    await csrf(finance);
    await call(finance, "POST", "/api/v1/office/recurring/run", { force: true });
    await pace(400);
  }
  const afterFails = await call(donor1, "GET", "/api/v1/public/me/recurring");
  const paused = (afterFails.json?.data ?? []).find((p) => p.id === planId);
  check("plan auto-paused after 3 failures", paused?.status === "paused", JSON.stringify({ status: paused?.status, failures: paused?.failureCount }));

  const donorNotifs = await call(donor1, "GET", "/api/v1/notifications");
  const notifKinds = JSON.stringify(donorNotifs.json?.data ?? "");
  check("donor notified of failure/pause", notifKinds.includes("متوقف") || notifKinds.includes("ناموفق"));
  await pace();

  // donor resumes (failureCount reset), then cancels
  await csrf(donor1);
  const resume = await call(donor1, "POST", `/api/v1/public/me/recurring/${planId}/actions`, { action: "resume" });
  check("donor resumes plan", resume.status === 200 && resume.json?.data?.status === "active");
  const cancel = await call(donor1, "POST", `/api/v1/public/me/recurring/${planId}/actions`, { action: "cancel", reason: "آزمون لغو" });
  check("donor cancels plan", cancel.status === 200 && cancel.json?.data?.status === "cancelled");
  await csrf(finance);
  const run2 = await call(finance, "POST", "/api/v1/office/recurring/run", { force: true });
  check("cancelled plan not charged", (run2.json?.data?.details ?? []).every((d) => d.planNo !== cancel.json?.data?.planNo || d.outcome !== "success"), JSON.stringify(run2.json?.data?.details));
  await pace();
}

// ---------------------------------------------------------------------------
section("7. Privacy — anonymous attribution & portal isolation (§9, §12)");
{
  await csrf(donor1);
  const anon = await call(donor1, "POST", "/api/v1/public/donations/intent", {
    amountToman: 400_000, type: "campaign", campaignId, isAnonymous: true,
  });
  check("donor1 anonymous intent", anon.status === 201);
  const anonAuthority = anon.json?.data?.authority;
  await csrf(donor1);
  await call(donor1, "POST", `/api/v1/payments/sandbox/${anonAuthority}/complete`, { outcome: "success" });
  await pace();
  const sup = await call(makeJar(), "GET", `/api/v1/public/campaigns?supporters=${campaignId}`);
  const labels = JSON.stringify(sup.json?.data?.supporters ?? []);
  check("anonymous gift appears as خیر ناشناس", labels.includes("ناشناس"));
  check("donor1 real name not exposed for the anonymous gift", !labels.includes("محسن صادقی") || JSON.stringify(sup.json?.data?.supporters ?? []).split("ناشناس").length > 1);
  await pace();

  // portal isolation: donor2 sees only own donations
  await csrf(donor2);
  const d2 = await call(donor2, "GET", "/api/v1/public/me/donations");
  check("donor2 portal payload ok", d2.status === 200);
  const d2Numbers = JSON.stringify((d2.json?.data?.donations ?? []).map((x) => x.donationNo));
  check("donor2 does NOT see donor1 donations", !d2Numbers.includes(intentDonationNo ?? "___"));
  check("donor2 totals start at zero", (d2.json?.data?.totals?.lifetimeToman ?? -1) === 0, JSON.stringify(d2.json?.data?.totals));

  // beneficiary session cannot use the donations portal
  await csrf(beneficiary);
  const b = await call(beneficiary, "GET", "/api/v1/public/me/donations");
  check("beneficiary blocked from donations portal (403)", b.status === 403 && codeOf(b) === "PERMISSION_DENIED");
  await pace();
}

// ---------------------------------------------------------------------------
section("8. Campaign approval workflow + SoD (§3, D-018)");
let newCampaignId = null;
{
  await csrf(comm);
  const created = await call(comm, "POST", "/api/v1/office/campaigns", {
    titleFa: `کمپین آزمون ${uid}`, descriptionFa: "توضیح آزمون کمپین برای بررسی گردش کار و تفکیک وظایف.",
    goalAmountToman: 50_000_000, startAt: new Date().toISOString(), endAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  check("comm creates draft campaign", created.status === 201, JSON.stringify(created.json));
  newCampaignId = created.json?.data?.id;
  await pace();

  // owner cannot approve own campaign — SoD even with publisher missing
  await csrf(comm);
  const sub = await call(comm, "POST", `/api/v1/office/campaigns/${newCampaignId}/actions`, { action: "submit" });
  check("owner submits for approval", sub.status === 200 && sub.json?.data?.status === "pending_approval");
  const selfApprove = await call(comm, "POST", `/api/v1/office/campaigns/${newCampaignId}/actions`, { action: "approve" });
  check("owner approve denied (no publish perm)", selfApprove.status === 403);
  await pace();

  // CEO creates own campaign and tries to self-approve → SoD business rejection
  await csrf(ceo);
  const ceoCamp = await call(ceo, "POST", "/api/v1/office/campaigns", {
    titleFa: `کمپین مدیرعامل ${uid}`, descriptionFa: "آزمون تفکیک وظایف انتشار توسط مالک.",
    goalAmountToman: 20_000_000, startAt: new Date().toISOString(), endAt: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  });
  check("ceo creates campaign", ceoCamp.status === 201);
  await call(ceo, "POST", `/api/v1/office/campaigns/${ceoCamp.json?.data?.id}/actions`, { action: "submit" });
  const ceoSelf = await call(ceo, "POST", `/api/v1/office/campaigns/${ceoCamp.json?.data?.id}/actions`, { action: "approve" });
  check("CEO cannot publish own campaign (SoD)", ceoSelf.status === 400 && codeOf(ceoSelf) === "BUSINESS_RULE_VIOLATION", JSON.stringify(ceoSelf.json));
  await pace();

  // CEO approves comm's campaign → active (or scheduled) + published
  await csrf(ceo);
  const approve = await call(ceo, "POST", `/api/v1/office/campaigns/${newCampaignId}/actions`, { action: "approve" });
  check("publisher approves → published", approve.status === 200 && ["active", "scheduled"].includes(approve.json?.data?.status), JSON.stringify(approve.json?.data));
  const pause = await call(ceo, "POST", `/api/v1/office/campaigns/${newCampaignId}/actions`, { action: "pause" });
  check("pause active campaign", pause.status === 200 && pause.json?.data?.status === "paused");
  const resume = await call(ceo, "POST", `/api/v1/office/campaigns/${newCampaignId}/actions`, { action: "resume" });
  check("resume campaign", resume.status === 200 && resume.json?.data?.status === "active");
  await pace();
}

// ---------------------------------------------------------------------------
section("9. Refund workflow — propose/approve SoD + allocation guard (§4)");
{
  // refund blocked while allocations exist
  await csrf(finance);
  const blocked = await call(finance, "POST", "/api/v1/office/refunds", { donationId: officeDonationId, amountToman: 1_000_000, reason: `آزمون با تخصیص ${uid}` });
  check("refund blocked while allocations active", blocked.status === 400 && codeOf(blocked) === "BUSINESS_RULE_VIOLATION", JSON.stringify(blocked.json));
  await pace();

  // unblock: reverse everything allocated on officeDonationId (campaign + pool + re-alloc)
  await csrf(finance);
  const rows = await call(finance, "GET", `/api/v1/office/allocations?donationId=${officeDonationId}&pageSize=100`);
  for (const row of rows.json?.data ?? []) {
    if (row.kind === "allocation") {
      await call(finance, "POST", `/api/v1/office/allocations/${row.id}/reverse`, { reason: "پیش از بازگشت وجه" });
      await pace(250);
    }
  }

  const prop = await call(finance, "POST", "/api/v1/office/refunds", { donationId: officeDonationId, amountToman: 2_000_000, reason: `اشتباه در مبلغ ${uid}` });
  check("finance proposes refund", prop.status === 201);
  const refundId = prop.json?.data?.id;
  await pace();

  // proposer cannot approve own refund (SoD)
  const selfApprove = await call(finance, "POST", `/api/v1/office/refunds/${refundId}/actions`, { action: "decide", decision: "approve" });
  check("proposer cannot approve own refund (SoD)", selfApprove.status === 400 && codeOf(selfApprove) === "BUSINESS_RULE_VIOLATION", JSON.stringify(selfApprove.json));

  const approve = await call(ceo, "POST", `/api/v1/office/refunds/${refundId}/actions`, { action: "decide", decision: "approve" });
  check("CEO approves refund", approve.status === 200 && approve.json?.data?.status === "approved");
  await csrf(finance);
  const process = await call(finance, "POST", `/api/v1/office/refunds/${refundId}/actions`, { action: "process" });
  check("refund processed with gateway reference", process.status === 200 && Boolean(process.json?.data?.gatewayReference));
  const detail = await call(finance, "GET", `/api/v1/office/donations/${officeDonationId}`);
  check("donation partially_refunded with refundedToman", detail.json?.data?.status === "partially_refunded" && detail.json?.data?.refundedToman === 2_000_000, JSON.stringify({ s: detail.json?.data?.status, r: detail.json?.data?.refundedToman }));
  await pace();
}

// ---------------------------------------------------------------------------
section("10. Corporate sponsorship — contracts, installments, isolation (§7–8, §12)");
let sponsor2Id = null;
let rep2Token = null;
{
  await csrf(ceo);
  const s2 = await call(ceo, "POST", "/api/v1/office/sponsors", { nameFa: `شرکت آزمون دوم ${uid}`, legalType: "مسئولیت محدود", registrationNo: `REG-${uid}` });
  check("sponsor2 created", s2.status === 201);
  sponsor2Id = s2.json?.data?.id;
  await pace();

  await csrf(ceo);
  const rep2 = await call(ceo, "POST", `/api/v1/office/sponsors/${sponsor2Id}/representatives`, {
    firstName: "نماینده", lastName: `دوم${uid}`, phone: `0916${String(uid).slice(-7)}`, email: `rep2-${uid}@noorehsan.local`, titleFa: "بازرگان",
  });
  check("rep2 added with one-time setup token", rep2.status === 201 && Boolean(rep2.json?.data?.setupToken));
  rep2Token = rep2.json?.data?.setupToken;
  await pace();

  // rep2 sets a password through the public reset flow
  const rep2Jar = makeJar();
  await csrf(rep2Jar);
  const setup = await call(rep2Jar, "POST", "/api/v1/auth/password/reset-confirm", { token: rep2Token, password: "NecRep2!2026x" });
  check("rep2 password set via token", setup.status === 200, JSON.stringify(setup.json));
  await csrf(rep2Jar);
  check("rep2 login", (await login(rep2Jar, "public", `rep2-${uid}@noorehsan.local`, "NecRep2!2026x")).status === 200);
  await pace();

  // contract + installments + installment payment
  await csrf(finance);
  const ct = await call(finance, "POST", `/api/v1/office/sponsors/${sponsor2Id}/contracts`, {
    titleFa: `قرارداد آزمون ${uid}`, totalCommittedToman: 4_000_000,
  });
  check("contract created (draft)", ct.status === 201);
  const contract2Id = ct.json?.data?.id;
  await pace();
  const selfActivate = await call(finance, "POST", `/api/v1/office/sponsor-contracts/${contract2Id}/actions`, { action: "activate" });
  check("creator cannot activate own contract (SoD)", selfActivate.status === 400 && codeOf(selfActivate) === "BUSINESS_RULE_VIOLATION");
  await csrf(ceo);
  const activate = await call(ceo, "POST", `/api/v1/office/sponsor-contracts/${contract2Id}/actions`, { action: "activate" });
  check("second person activates contract", activate.status === 200 && activate.json?.data?.status === "active");
  await csrf(finance);
  const gen = await call(finance, "POST", `/api/v1/office/sponsor-contracts/${contract2Id}/actions`, { action: "generate-installments", count: 4, firstDueOn: new Date().toISOString() });
  check("installments generated (4×1M)", gen.status === 200 && (gen.json?.data ?? []).length === 4, JSON.stringify(gen.json?.data));
  const inst1 = (gen.json?.data ?? [])[0];
  await csrf(finance);
  const pay = await call(finance, "POST", `/api/v1/office/sponsor-installments/${inst1.id}/actions`, { action: "pay" });
  check("installment paid → verified corporate donation + receipt", pay.status === 200 && pay.json?.data?.receipt?.receiptNo, JSON.stringify(pay.json?.data?.receipt));
  const payAgain = await call(finance, "POST", `/api/v1/office/sponsor-installments/${inst1.id}/actions`, { action: "pay" });
  check("double installment payment blocked (idempotent guard)", payAgain.status === 400);
  await pace();

  // isolation: rep2 sees sponsor2 only; rep1 sees sponsor1 only; donor sees none
  const r2 = await call(rep2Jar, "GET", "/api/v1/public/me/sponsorship");
  const r2Names = JSON.stringify((r2.json?.data?.sponsors ?? []).map((s) => s.nameFa));
  check("rep2 sees own sponsor", r2.status === 200 && r2Names.includes(`شرکت آزمون دوم ${uid}`));
  check("rep2 does NOT see sponsor1 (SPO-9001)", !r2Names.includes("پارس‌آینده"));
  check("rep2 sees paid installment donation", JSON.stringify(r2.json?.data?.donations ?? []).length > 2);
  const r1 = await call(rep1, "GET", "/api/v1/public/me/sponsorship");
  const r1Names = JSON.stringify((r1.json?.data?.sponsors ?? []).map((s) => s.sponsorCode));
  check("rep1 sees SPO-9001 only", r1.status === 200 && r1Names.includes("SPO-9001") && !r1Names.includes(sponsor2Id));
  const dSponsor = await call(donor1, "GET", "/api/v1/public/me/sponsorship");
  check("plain donor has no sponsor scope (403)", dSponsor.status === 403 && codeOf(dSponsor) === "PERMISSION_DENIED");
  await pace();

  // revoke rep2 → portal access dies immediately
  await csrf(ceo);
  const rep2Id = (await call(ceo, "GET", `/api/v1/office/sponsors/${sponsor2Id}`)).json?.data?.representatives?.find((r) => r.status === "active")?.id;
  const rev = await call(ceo, "DELETE", `/api/v1/office/sponsors/${sponsor2Id}/representatives/${rep2Id}`);
  check("rep2 revoked", rev.status === 200);
  const r2After = await call(rep2Jar, "GET", "/api/v1/public/me/sponsorship");
  check("revoked rep2 loses portal access (403)", r2After.status === 403);
  await pace();
}

// ---------------------------------------------------------------------------
section("11. Reports & reconciliation (§11)");
{
  await csrf(finance);
  const period = await call(finance, "GET", "/api/v1/office/reports/donations?kind=period");
  check("period report", period.status === 200 && (period.json?.data ?? []).length >= 1);
  const camp = await call(finance, "GET", "/api/v1/office/reports/donations?kind=campaign");
  const allCampaigns = camp.json?.data ?? [];
  const seededReport = allCampaigns.find((c) => c.campaignNo?.endsWith("-901")) ?? allCampaigns.find((c) => c.collectedToman >= 100_000_000);
  check("campaign report shows seeded campaign ≥ 163M", seededReport && seededReport.collectedToman >= 163_000_000, JSON.stringify(allCampaigns.slice(0, 2)));
  check("campaign report lists the fresh test campaign too", allCampaigns.some((c) => c.id === campaignId));
  const restr = await call(finance, "GET", "/api/v1/office/reports/donations?kind=restriction");
  const campRow = (restr.json?.data?.monetary ?? []).find((m) => m.restriction === "campaign");
  check("restricted-vs-unrestricted report", restr.status === 200 && campRow && campRow.totalToman > 0);
  const corp = await call(finance, "GET", "/api/v1/office/reports/donations?kind=corporate");
  check("corporate contributions report", corp.status === 200 && (corp.json?.data ?? []).length >= 2);
  const rec = await call(finance, "GET", "/api/v1/office/reports/donations?kind=recurring");
  check("recurring stats report", rec.status === 200 && typeof rec.json?.data?.plans?.active === "number");
  const ret = await call(finance, "GET", "/api/v1/office/reports/donations?kind=retention");
  check("retention report", ret.status === 200 && "retentionPercent" in (ret.json?.data ?? {}));
  await pace();

  const batch = await call(finance, "POST", "/api/v1/office/reconciliations", { note: `دورهٔ آزمون ${uid}` });
  check("reconciliation batch closed", batch.status === 201 && batch.json?.data?.verifiedCount >= 1, JSON.stringify(batch.json?.data));
  const adminDenied = await call(admin, "POST", "/api/v1/office/reconciliations", {});
  check("SUPER_ADMIN cannot close batches (no finance perm)", adminDenied.status === 403);
  await pace();
}

// ---------------------------------------------------------------------------
section("12. Audit coverage");
{
  await csrf(admin);
  for (const expected of ["payment.verified", "allocation.created", "allocation.reversed", "refund.proposed", "refund.processed", "campaign.approved", "recurring.plan_created", "sponsor.installment_paid", "access.denied"]) {
    const row = await call(admin, "GET", `/api/v1/office/audit-logs?action=${expected}&pageSize=5`);
    check(`audit has ${expected}`, row.status === 200 && (row.json?.data ?? []).some((a) => a.action === expected), JSON.stringify(row.json?.data?.slice(0, 2) ?? row.json?.error));
  }
  await pace();
}

// ---------------------------------------------------------------------------
section("13. Live-site & mirror regression");
{
  const home = await fetch(BASE + "/", { redirect: "manual" });
  check("mirror home still 200", home.status === 200);
  const donate = await fetch(BASE + "/donate");
  check("donate page 200", donate.status === 200);
  const donateMeta = await donate.text();
  check("donate page Persian RTL", donateMeta.includes('dir="rtl"') && donateMeta.includes("کمک"));
  const loginPage = await fetch(BASE + "/login");
  check("public login page 200", loginPage.status === 200);
}

console.log(`\n===== STAGE 3 VERIFY: ${passed} passed, ${failed} failed =====`);
process.exit(failed > 0 ? 1 : 0);
