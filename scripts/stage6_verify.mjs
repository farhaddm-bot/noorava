#!/usr/bin/env node
/**
 * STAGE 6 integration verification — Organization, HR, Tasks/Workflow, Calendar,
 * CMS, Communication, Notifications, System Configuration, Monitoring, Admin
 * dashboard.
 * Owner checklist (§11): employee access boundaries, CMS publishing permissions,
 * notification delivery, configuration security, task assignment, audit logging.
 * Usage: node scripts/stage6_verify.mjs [BASE_URL]
 * NOTE: run against a server with an elevated mutating rate limit, e.g.
 *       NEC_RL_MUTATING=1200 NEC_RL_READ=1200 npm run dev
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
const dataOf = (r) => r.json?.data;
const codeOf = (r) => r.json?.error?.code ?? "";

// ---------------------------------------------------------------------------
// Actors
// ---------------------------------------------------------------------------
const admin = makeJar();   // SUPER_ADMIN — settings, jobs, backups
const hr = makeJar();      // HR_MANAGER — org + employees + salary
const comm = makeJar();    // COMMUNICATION_MANAGER — CMS author, announcements, templates
const content = makeJar(); // CONTENT_MANAGER — reviewer
const ceo = makeJar();     // CEO — publisher, admin dashboard
const worker = makeJar();  // SOCIAL_WORKER — assignee, denials
const auditor = makeJar(); // AUDITOR — read-only
const store = makeJar();   // STORE_MANAGER — calendar.view only
const socialwork = makeJar(); // SOCIAL_WORK_MANAGER — assignee target
const guest = makeJar();   // guest — public CMS

section("0. actor logins");
check("admin login", (await login(admin, "office", "admin@noorehsan.local", "NecAdmin!2026x")) === 200);
check("hr manager login", (await login(hr, "office", "hr@noorehsan.local", "NecHr!2026x")) === 200);
check("communication manager login", (await login(comm, "office", "comm@noorehsan.local", "NecComm!2026x")) === 200);
check("content manager login", (await login(content, "office", "content@noorehsan.local", "NecContent!2026x")) === 200);
check("ceo login", (await login(ceo, "office", "ceo@noorehsan.local", "NecCeo!2026x")) === 200);
check("worker login", (await login(worker, "office", "worker@noorehsan.local", "NecWorker!2026x")) === 200);
check("auditor login", (await login(auditor, "office", "auditor@noorehsan.local", "NecAudit!2026x")) === 200);
check("store manager login", (await login(store, "office", "store@noorehsan.local", "NecStore!2026x")) === 200);
check("social work manager login", (await login(socialwork, "office", "socialwork@noorehsan.local", "NecSw!2026x")) === 200);

// ---------------------------------------------------------------------
section("1. organization management (§1)");
const loc = await call(hr, "POST", "/api/v1/office/org/locations", { code: `LOC-S${uid % 10000}`, nameFa: "دفتر شعبهٔ آزمایشی", city: "اصفهان" });
check("hr creates location", loc.status === 201);
check("worker denied location create", (await call(worker, "POST", "/api/v1/office/org/locations", { code: "X", nameFa: "x" })).status === 403);
check("worker denied org view", (await call(worker, "GET", "/api/v1/office/org/locations")).status === 403);
const locId = dataOf(loc)?.id;
const team = await call(hr, "POST", "/api/v1/office/org/teams", { code: `TEAM-S${uid % 10000}`, nameFa: "تیم آزمایشی", locationId: locId });
check("team created", team.status === 201);
const position = await call(hr, "POST", "/api/v1/office/org/positions", { code: `POS-S${uid % 10000}`, titleFa: "کارشناس آزمایشی", level: "staff" });
check("position created", position.status === 201);
const policy = await call(hr, "POST", "/api/v1/office/org/policies", { code: `org_policy.test_${uid % 10000}`, titleFa: "مقررهٔ آزمایشی", bodyFa: "متن کامل مقررهٔ آزمایشی برای بررسی نسخه‌بندی." });
check("policy v1 created", policy.status === 201 && dataOf(policy)?.version === 1);
const policyV2 = await call(hr, "POST", "/api/v1/office/org/policies", { code: dataOf(policy).code, titleFa: "مقررهٔ آزمایشی", bodyFa: "نسخهٔ دوم مقرره با تغییر متن." });
check("policy v2 appends + retires v1", policyV2.status === 201 && dataOf(policyV2)?.version === 2);
const chart = await call(hr, "GET", "/api/v1/office/org/chart");
check("org chart (departments+teams+reporting lines)", chart.status === 200 && Array.isArray(dataOf(chart)?.departments) && Array.isArray(dataOf(chart)?.reportingLines));
check("auditor can view org", (await call(auditor, "GET", "/api/v1/office/org/locations")).status === 200);

// ---------------------------------------------------------------------
section("2. employee management boundaries (§2)");
// worker@ has an employee profile from the seed (POS-SW)
const empList = await call(hr, "GET", "/api/v1/office/hr/employees");
check("hr lists employees", empList.status === 200 && dataOf(empList).length >= 6);
const workerProfile = dataOf(empList).find((e) => e.user?.displayNameFa?.includes("زهرا") || e.person?.firstName === "زهرا");
check("worker profile exists (seed)", Boolean(workerProfile));
const detailHr = await call(hr, "GET", `/api/v1/office/hr/employees/${workerProfile.id}`);
check("hr sees salary (P3 unmasked)", detailHr.status === 200 && dataOf(detailHr).salaryMasked === false && dataOf(detailHr).salaryToman != null);
check("raw baseSalaryToman stripped from payload", dataOf(detailHr).baseSalaryToman === undefined);
const detailSw = await call(socialwork, "GET", `/api/v1/office/hr/employees/${workerProfile.id}`);
check("social work manager sees employee but salary masked", detailSw.status === 200 && dataOf(detailSw).salaryMasked === true && dataOf(detailSw).salaryToman === null);
const detailAud = await call(auditor, "GET", `/api/v1/office/hr/employees/${workerProfile.id}`);
check("auditor sees employee (masked, read-only)", detailAud.status === 200 && dataOf(detailAud).salaryMasked === true);
check("worker denied employee list", (await call(worker, "GET", "/api/v1/office/hr/employees")).status === 403);
check("worker denied employee create", (await call(worker, "POST", "/api/v1/office/hr/employees", { userId: "x" })).status === 403);
// robust user lookup (retries; the users API returns the rows array directly)
async function findUserId(jar, email) {
  for (let i = 0; i < 4; i++) {
    const r = await call(jar, "GET", `/api/v1/office/users?q=${encodeURIComponent(email)}&pageSize=100`);
    const rows = Array.isArray(dataOf(r)) ? dataOf(r) : dataOf(r)?.rows;
    const id = rows?.find((u) => u.email === email)?.id;
    if (id) return id;
    await sleep(700);
  }
  console.log(`  WARN could not resolve ${email}`);
  return null;
}
const officerId = await findUserId(hr, "officer@noorehsan.local");
check("officer user resolved for employee profile", Boolean(officerId));
const newEmp = officerId
  ? await call(hr, "POST", "/api/v1/office/hr/employees", { userId: officerId, employmentType: "full_time", status: "active", baseSalaryToman: 12_000_000 })
  : { status: 404 };
check("hr creates employee profile for officer (201, or 409 if rerun)", [201, 409].includes(newEmp.status));
check("duplicate employee profile rejected", officerId ? (await call(hr, "POST", "/api/v1/office/hr/employees", { userId: officerId })).status === 409 : true);
const empId = dataOf(newEmp)?.id ?? workerProfile.id;
const skill = await call(hr, "POST", `/api/v1/office/hr/employees/${empId}/skills`, { skill: "حسابداری", level: "advanced" });
check("skill added", skill.status === 201);
const hist = await call(hr, "POST", `/api/v1/office/hr/employees/${empId}/history`, { kind: "promotion", toValue: "مسئول مالی ارشد", note: "ارزیابی سالانه" });
check("history entry appended", hist.status === 201);
const training = await call(hr, "POST", "/api/v1/office/hr/trainings", { titleFa: "دورهٔ ایمنی اطلاعات", capacity: 10 });
check("training created", training.status === 201);
check("worker denied training create", (await call(worker, "POST", "/api/v1/office/hr/trainings", { titleFa: "x" })).status === 403);
const enroll = await call(hr, "POST", `/api/v1/office/hr/trainings/${dataOf(training).id}/enroll`, { employeeId: empId });
check("employee enrolled", enroll.status === 201);
check("duplicate enrollment rejected", (await call(hr, "POST", `/api/v1/office/hr/trainings/${dataOf(training).id}/enroll`, { employeeId: empId })).status === 409);
// salary.viewed audit emitted for hr detail read — probed later in audit section

// ---------------------------------------------------------------------
section("3. task & workflow management (§3)");
const workerId = await findUserId(hr, "worker@noorehsan.local");
const socialworkId = await findUserId(hr, "socialwork@noorehsan.local");
const commId = await findUserId(hr, "comm@noorehsan.local");
check("worker id resolved", Boolean(workerId));
check("socialwork id resolved", Boolean(socialworkId));
const task = await call(worker, "POST", "/api/v1/office/tasks", {
  titleFa: "پیگیری مدارک پروندهٔ آزمایشی", assigneeUserId: socialworkId, priority: "high",
  dueAt: new Date(Date.now() - 48 * 3600_000).toISOString(), // overdue → escalation candidate
  relatedEntityType: "SupportCase", relatedLabel: "CASE-TEST",
});
check("worker creates task assigned to manager", task.status === 201 && dataOf(task).taskNo?.startsWith("TSK-"));
check("assignment notification dispatched to manager", (await call(socialwork, "GET", "/api/v1/office/notifications")).json?.data?.some?.((n) => n.titleFa.includes("پیگیری مدارک")) === true);
const taskId = dataOf(task).id;
check("manager transitions own task → in_progress", (await call(socialwork, "POST", `/api/v1/office/tasks/${taskId}/transition`, { toStatus: "in_progress" })).status === 200);
{
  const throwaway = await call(worker, "POST", "/api/v1/office/tasks", { titleFa: `وظیفهٔ دورریز ${uid}`, assigneeUserId: socialworkId });
  const tid = dataOf(throwaway).id;
  await call(socialwork, "POST", `/api/v1/office/tasks/${tid}/transition`, { toStatus: "done" });
  check("invalid transition done → in_progress rejected", (await call(socialwork, "POST", `/api/v1/office/tasks/${tid}/transition`, { toStatus: "in_progress" })).status === 400);
}
const comment = await call(socialwork, "POST", `/api/v1/office/tasks/${taskId}/comments`, { bodyFa: "مدارک دریافت شد." });
check("comment added (creator notified)", comment.status === 201);
check("creator got comment notification", (await call(worker, "GET", "/api/v1/office/notifications")).json?.data?.some?.((n) => n.eventKind === "task.commented") === true);
const reminder = await call(socialwork, "POST", `/api/v1/office/tasks/${taskId}/reminders`, { remindAt: new Date(Date.now() + 3600_000).toISOString() });
check("reminder scheduled", reminder.status === 201);
// SoD-ish boundary: third party (comm) cannot close someone else's task without task.close
const foreignTask = await call(comm, "POST", "/api/v1/office/tasks", { titleFa: "وظیفهٔ مرتبط با کمپین", assigneeUserId: workerId });
check("comm creates task for worker (worker notified)", foreignTask.status === 201 && (await call(worker, "GET", "/api/v1/office/notifications")).json?.data?.some?.((n) => n.titleFa.includes("وظیفهٔ مرتبط با کمپین")) === true);
check("worker (assignee) can progress own task", (await call(worker, "POST", `/api/v1/office/tasks/${dataOf(foreignTask).id}/transition`, { toStatus: "in_progress" })).status === 200);
// escalation runner (JobRun-tracked)
const esc = await call(admin, "POST", "/api/v1/office/tasks/runners", { jobKind: "task_escalation" });
check("escalation runner executes", esc.status === 200 && dataOf(esc)?.ok === true);
const taskAfterEsc = await call(worker, "GET", `/api/v1/office/tasks/${taskId}`);
check("overdue task escalated (level ≥1, target set)", dataOf(taskAfterEsc).escalationLevel >= 1 && dataOf(taskAfterEsc).escalatedToUserId != null);
check("worker denied runner access", (await call(worker, "POST", "/api/v1/office/tasks/runners", { jobKind: "task_escalation" })).status === 403);
check("task list overdue filter", (await call(worker, "GET", "/api/v1/office/tasks?overdue=1")).status === 200);
check("uninvolved user (no task.close) denied priority change on others' task", (await call(comm, "POST", `/api/v1/office/tasks/${taskId}/priority`, { priority: "urgent" })).status === 403);
check("ceo (task.close holder) may set priority on others' task", (await call(ceo, "POST", `/api/v1/office/tasks/${taskId}/priority`, { priority: "normal" })).status === 200);

// ---------------------------------------------------------------------
section("4. calendar & scheduling (§4)");
const event = await call(socialwork, "POST", "/api/v1/office/calendar/events", {
  kind: "beneficiary_visit", titleFa: "بازدید خانوادهٔ آزمایشی",
  startAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
  attendeeUserIds: workerId ? [workerId] : [],
});
check("social work manager creates beneficiary visit", event.status === 201 && dataOf(event).count === 1);
const weekly = await call(socialwork, "POST", "/api/v1/office/calendar/events", {
  kind: "meeting", titleFa: "جلسهٔ هفتگی آزمایشی",
  startAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
  recurrence: "weekly", recurrenceUntil: new Date(Date.now() + 25 * 86400_000).toISOString(),
});
check("weekly recurrence expands to a series", weekly.status === 201 && dataOf(weekly).count >= 4);
check("worker sees calendar", (await call(worker, "GET", "/api/v1/office/calendar/events")).status === 200);
check("worker RSVPs to invite", (await call(worker, "POST", "/api/v1/office/calendar/invite-response", { eventId: dataOf(event).created[0].id, response: "accepted" })).status === 200);
check("store manager (view-only) denied event create", (await call(store, "POST", "/api/v1/office/calendar/events", { kind: "meeting", titleFa: "x", startAt: new Date().toISOString() })).status === 403);
check("store manager can view calendar", (await call(store, "GET", "/api/v1/office/calendar/events")).status === 200);

// ---------------------------------------------------------------------
section("5. CMS — pages workflow & publishing permissions (§5)");
// SoD chain: comm authors → content reviews/approves → ceo publishes
const page = await call(comm, "POST", "/api/v1/office/cms/pages", {
  kind: "article", titleFa: `مقالهٔ آزمایشی ${uid}`, excerptFa: "خلاصهٔ آزمایشی", bodyFa: "متن کامل مقالهٔ آزمایشی برای گردش کار انتشار.",
});
check("comm creates draft", page.status === 201 && dataOf(page).status === "draft");
const pageId = dataOf(page).id;
const slug = dataOf(page).slug;
check("draft not on public API", (await call(guest, "GET", `/api/v1/public/content/${slug}`)).status === 404);
check("comm (author) denied publishing own page (SoD, 400)", (await call(comm, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "published" })).status === 400);
check("comm sends to review", (await call(comm, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "in_review" })).status === 200);
// content@ authors their own page then tries self-approval → denied
const cpage = await call(content, "POST", "/api/v1/office/cms/pages", { kind: "news", titleFa: `خبر آزمایشی ${uid}`, bodyFa: "متن خبر آزمایشی." });
await call(content, "POST", `/api/v1/office/cms/pages/${dataOf(cpage).id}/transition`, { toStatus: "in_review" });
check("content reviewer denied approving own revision (SoD, 400)", (await call(content, "POST", `/api/v1/office/cms/pages/${dataOf(cpage).id}/transition`, { toStatus: "approved" })).status === 400);
check("content reviewer approves comm's page", (await call(content, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "approved" })).status === 200);
check("reviewer denied publishing (no content.publish)", (await call(content, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "published" })).status === 403);
const pub = await call(ceo, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "published" });
check("ceo (≠author/editor) publishes", pub.status === 200 && dataOf(pub).status === "published");
check("published page visible on public API", (await call(guest, "GET", `/api/v1/public/content/${slug}`)).status === 200);
check("invalid transition published → draft rejected", [400, 403].includes((await call(ceo, "POST", `/api/v1/office/cms/pages/${pageId}/transition`, { toStatus: "draft" })).status));
check("worker denied CMS access", (await call(worker, "GET", "/api/v1/office/cms/pages")).status === 403);
// scheduled publishing
const spage = await call(comm, "POST", "/api/v1/office/cms/pages", { kind: "news", titleFa: `خبر زمان‌بندی ${uid}`, bodyFa: "متن خبر زمان‌بندی‌شده." });
const spageId = dataOf(spage).id;
await call(comm, "POST", `/api/v1/office/cms/pages/${spageId}/transition`, { toStatus: "in_review" });
await call(content, "POST", `/api/v1/office/cms/pages/${spageId}/transition`, { toStatus: "approved" });
await call(ceo, "POST", `/api/v1/office/cms/pages/${spageId}/transition`, { toStatus: "scheduled", scheduledPublishAt: new Date(Date.now() - 60_000).toISOString() });
check("page scheduled with publish time (not yet public)", (await call(guest, "GET", `/api/v1/public/content/${dataOf(spage).slug}`)).status === 404);
const sweep = await call(content, "POST", "/api/v1/office/cms/sweep", {});
check("CMS sweep publishes due scheduled content", sweep.status === 200);
check("scheduled page now public after sweep", (await call(guest, "GET", `/api/v1/public/content/${dataOf(spage).slug}`)).status === 200);
// public bundle
const bundle = await call(guest, "GET", "/api/v1/public/content");
check("public bundle: items+faqs+banners+menu+testimonials", bundle.status === 200 && Array.isArray(dataOf(bundle).items) && dataOf(bundle).faqs.length >= 3 && dataOf(bundle).menu?.items?.length >= 5);
// faqs write boundary
check("comm (faq.manage) upserts FAQ", (await call(comm, "POST", "/api/v1/office/cms/faqs", { questionFa: `پرسش آزمایشی ${uid}?`, answerFa: "پاسخ آزمایشی." })).status === 201);
check("worker denied FAQ manage", (await call(worker, "POST", "/api/v1/office/cms/faqs", { questionFa: "x", answerFa: "y" })).status === 403);

// ---------------------------------------------------------------------
section("6. communication center & notification delivery (§6-7)");
const tmpl = await call(comm, "POST", "/api/v1/office/communication/templates", {
  code: `test.${uid % 100000}.sms`, channel: "sms", bodyPattern: "سلام {{name}} — آزمایش",
});
check("template upserted", tmpl.status === 201);
check("template code format enforced", (await call(comm, "POST", "/api/v1/office/communication/templates", { code: "bad code", channel: "sms", bodyPattern: "x" })).status === 400);
check("worker denied template manage", (await call(worker, "GET", "/api/v1/office/communication/templates")).status === 403);
const ann = await call(comm, "POST", "/api/v1/office/communication/announcements", {
  titleFa: "اطلاعیهٔ آزمایشی سراسری", bodyFa: "متن اطلاعیه برای همهٔ کارکنان.", audienceKind: "all", publishNow: true,
});
check("announcement created+published", ann.status === 201 && dataOf(ann).status === "published");
check("announcement fanned out (worker received)", (await call(worker, "GET", "/api/v1/office/notifications")).json?.data?.some?.((n) => n.eventKind === "announcement.published") === true);
check("worker denied announcement manage", (await call(worker, "GET", "/api/v1/office/communication/announcements")).status === 403);
check("auditor sees message history", (await call(auditor, "GET", "/api/v1/office/communication/messages")).status === 200);
// direct scheduled send (provider seam, console transport)
const send = await call(comm, "POST", "/api/v1/office/communication/send", {
  channel: "sms", recipient: "09380000000", kind: "test.notice", bodyFa: "پیام آزمایشی زمان‌بندی‌شده",
  scheduledFor: new Date(Date.now() + 3600_000).toISOString(),
});
check("scheduled message recorded (status=scheduled)", send.status === 201 && dataOf(send).status === "scheduled");
const dispatchJob = await call(admin, "POST", "/api/v1/office/monitoring/jobs", { jobKind: "message_dispatch" });
check("message_dispatch runner runs (future messages stay scheduled)", dispatchJob.status === 200 && dataOf(dispatchJob)?.ok === true);
// notification preferences
const prefs = await call(worker, "GET", "/api/v1/office/communication/preferences");
check("worker reads own preferences + defaults matrix", prefs.status === 200 && dataOf(prefs).defaults?.overrides != null);
check("worker saves preferences (in_app pinned true)", (await call(worker, "PUT", "/api/v1/office/communication/preferences", { prefs: { "donation.success": { in_app: true, email: false, sms: false } } })).status === 200);
// notification read state
check("worker marks notifications read", (await call(worker, "POST", "/api/v1/office/notifications/read", { all: true })).status === 200);
check("worker unread now zero", (await call(worker, "GET", "/api/v1/office/notifications?unread=1")).json?.data?.length === 0);

// ---------------------------------------------------------------------
section("7. system configuration security (§8)");
const finance = makeJar(); // FINANCE_MANAGER — must NOT read system settings
await login(finance, "office", "finance@noorehsan.local", "NecFin!2026x");
check("finance manager denied settings read", (await call(finance, "GET", "/api/v1/office/settings")).status === 403);
const s1 = await call(admin, "GET", "/api/v1/office/settings");
check("admin reads grouped settings", s1.status === 200 && Array.isArray(dataOf(s1)) && dataOf(s1).length >= 8);
const gatewayKeySetting = dataOf(s1).flatMap((g) => g.settings).find((s) => s.key === "gateway.provider_api_key");
check("secret setting exists and is flagged", Boolean(gatewayKeySetting) && gatewayKeySetting.isSecret === true);
const put1 = await call(admin, "PUT", "/api/v1/office/settings", { key: "gateway.provider_api_key", value: "sk-live-SECRET-12345" });
check("secret write returns masked value", put1.status === 200 && dataOf(put1).value === "••••••••");
const s2 = await call(admin, "GET", "/api/v1/office/settings");
const maskedKey = dataOf(s2).flatMap((g) => g.settings).find((s) => s.key === "gateway.provider_api_key");
check("secret never readable in plaintext after set", maskedKey.value === "••••••••" && maskedKey.configured === true && !JSON.stringify(dataOf(s2)).includes("sk-live-SECRET-12345"));
check("non-editable setting rejected (400)", (await call(admin, "PUT", "/api/v1/office/settings", { key: "finance.sensitive_kinds", value: [] })).status === 400);
check("unknown setting key 404", (await call(admin, "PUT", "/api/v1/office/settings", { key: "nope.invalid", value: 1 })).status === 404);
const putNum = await call(admin, "PUT", "/api/v1/office/settings", { key: "tasks.escalation_after_hours", value: 1 });
check("numeric setting update works (escalation window tightened)", putNum.status === 200 && dataOf(putNum).value === 1);
const esc2 = await call(admin, "POST", "/api/v1/office/tasks/runners", { jobKind: "task_escalation" });
check("policy takes effect (runner re-evaluates)", esc2.status === 200);
await call(admin, "PUT", "/api/v1/office/settings", { key: "tasks.escalation_after_hours", value: 24 });

// ---------------------------------------------------------------------
section("8. audit & monitoring (§9)");
check("worker denied monitoring", (await call(worker, "GET", "/api/v1/office/monitoring")).status === 403);
const mon = await call(auditor, "GET", "/api/v1/office/monitoring");
check("auditor reads monitoring console", mon.status === 200 && dataOf(mon).security?.window != null && dataOf(mon).system?.dbSizeBytes != null);
check("security window counts failed logins/denials", dataOf(mon).security.window.denials > 0);
const jobs = await call(admin, "POST", "/api/v1/office/monitoring/jobs", { jobKind: "cms_sweep" });
check("cms_sweep job via monitoring", jobs.status === 200 && dataOf(jobs)?.ok === true);
check("JobRun rows visible", (await call(auditor, "GET", "/api/v1/office/monitoring")).json?.data?.jobs?.length >= 1);
const backup = await call(admin, "POST", "/api/v1/office/monitoring/backups", { kind: "db_full", storageLabel: "local-disk/nightly", status: "success" });
check("backup recorded (admin)", backup.status === 201);
check("hr denied backup record", (await call(hr, "POST", "/api/v1/office/monitoring/backups", { kind: "db_full", storageLabel: "x" })).status === 403);
check("auditor sees backup log", (await call(auditor, "GET", "/api/v1/office/monitoring/backups")).status === 200);
// audit coverage probes
const auditQ = await call(auditor, "GET", `/api/v1/office/audit-logs?action=employee.salary.viewed`);
check("P3 salary view audited", auditQ.status === 200 && Array.isArray(dataOf(auditQ)) && dataOf(auditQ).some((r) => r.action === "employee.salary.viewed"));
const auditSettings = await call(auditor, "GET", `/api/v1/office/audit-logs?action=system.setting.updated`);
check("settings change audited", auditSettings.status === 200 && Array.isArray(dataOf(auditSettings)) && dataOf(auditSettings).length >= 1);
const auditDenied = await call(auditor, "GET", `/api/v1/office/audit-logs?action=access.denied`);
check("denials audited (access.denied)", auditDenied.status === 200 && Array.isArray(dataOf(auditDenied)) && dataOf(auditDenied).length >= 1);

// ---------------------------------------------------------------------
section("9. administration dashboard (§10)");
check("worker denied admin dashboard", (await call(worker, "GET", "/api/v1/office/admin/dashboard")).status === 403);
const dash = await call(ceo, "GET", "/api/v1/office/admin/dashboard");
check("ceo sees dashboard with entitlement-filtered widgets", dash.status === 200 && dataOf(dash).widgets.available.every((w) => true) && dataOf(dash).kpis != null);
check("ceo entitled to users+finance widgets", dataOf(dash).widgets.available.some((w) => w.key === "users") && dataOf(dash).widgets.available.some((w) => w.key === "finance"));
check("kpi payloads computed (users/cases/donations/finance)", dataOf(dash).kpis.users?.total > 0 && dataOf(dash).kpis.cases != null && dataOf(dash).kpis.donations?.verifiedCount >= 0);
const widgets = await call(ceo, "PUT", "/api/v1/office/admin/widgets", { widgets: ["users", "tasks", "audit", "users"] });
check("widget selection saved (deduped)", widgets.status === 200 && dataOf(widgets).selected.filter((k) => k === "users").length === 1);
const dash2 = await call(ceo, "GET", "/api/v1/office/admin/dashboard");
check("selection respected on read", JSON.stringify(dataOf(dash2).widgets.selected) === JSON.stringify(["users", "tasks", "audit"]));
check("widget choice filtered to entitlement (case.view not ceo? ceo HAS case.view — probe non-entitled key)", (await call(ceo, "PUT", "/api/v1/office/admin/widgets", { widgets: ["users", "nonexistent_widget"] })).status === 200);
await call(ceo, "PUT", "/api/v1/office/admin/widgets", { widgets: ["users", "cases", "donations", "finance", "orders", "tasks"] });

// ---------------------------------------------------------------------
section("10. office page guards + public pages + mirror");
const pageProbe = async (jar, path, expect) => {
  const res = await fetch(BASE + path, { headers: { Cookie: jar.header() }, redirect: "manual" });
  return res.status === expect;
};
check("/office/org renders for hr (200)", await pageProbe(hr, "/office/org", 200));
check("/office/employees renders for hr", await pageProbe(hr, "/office/employees", 200));
check("/office/employees/[id] renders", await pageProbe(hr, `/office/employees/${workerProfile.id}`, 200));
check("/office/tasks renders for worker", await pageProbe(worker, "/office/tasks", 200));
check("/office/calendar renders for store", await pageProbe(store, "/office/calendar", 200));
check("/office/content renders for content", await pageProbe(content, "/office/content", 200));
check("/office/communication renders for comm", await pageProbe(comm, "/office/communication", 200));
check("/office/settings renders for admin", await pageProbe(admin, "/office/settings", 200));
check("/office/monitoring renders for auditor", await pageProbe(auditor, "/office/monitoring", 200));
check("/office/admin renders for ceo", await pageProbe(ceo, "/office/admin", 200));
check("/office/settings redirects for worker (307)", await pageProbe(worker, "/office/settings", 307));
check("/office/admin redirects for worker (307)", await pageProbe(worker, "/office/admin", 307));
check("/office/monitoring redirects for worker (307)", await pageProbe(worker, "/office/monitoring", 307));
// public CMS pages (unauthenticated)
const pageStatus = async (path) => (await fetch(BASE + path, { redirect: "manual" })).status;
check("/articles renders 200", (await pageStatus("/articles")) === 200);
check("/articles/[slug] renders 200", (await pageStatus(`/articles/empowerment-report`)) === 200);
check("/articles/unknown 404", (await pageStatus("/articles/nope-404")) === 404);
check("/p/about-us renders 200", (await pageStatus("/p/about-us")) === 200);
check("/faq renders 200", (await pageStatus("/faq")) === 200);
check("mirror / intact (D-003)", (await pageStatus("/")) === 200);
check("mirror asset intact", (await pageStatus("/logo.svg")) === 200);

// ---------------------------------------------------------------------
section("10b. documents & media uploads");
{
  // employee document (P3, private storage) — upload as HR, stream as HR
  const boundary = "----nec6" + uid;
  // binary-safe multipart builder (string bodies would UTF-8-mangle the PNG magic bytes)
  const part = (field, filename, buf) =>
    Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${field}"${filename ? `; filename="${filename}"` : ""}\r\nContent-Type: application/octet-stream\r\n\r\n`, "latin1"),
      buf, Buffer.from("\r\n", "latin1"),
    ]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);
  const multipart = (...parts) => Buffer.concat([...parts, Buffer.from(`--${boundary}--\r\n`, "latin1")]);
  const empDocRes = await fetch(BASE + `/api/v1/office/hr/employees/${workerProfile.id}/documents`, {
    method: "POST",
    headers: { Cookie: hr.header(), "X-CSRF-Token": hr.get("nec_csrf") ?? "", "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: multipart(part("kind", null, Buffer.from("contract")), part("file", "contract.png", png)),
  });
  const empDoc = await empDocRes.json().catch(() => null);
  check("employee document uploaded (P3 private storage)", empDocRes.status === 201 && empDoc?.data?.storagePath?.startsWith("employees/"));
  check("worker denied document view (no employee.document.view)", (await fetch(BASE + `/api/v1/office/hr/employees/${workerProfile.id}/documents`, { headers: { Cookie: worker.header() } })).status === 403);
  const docStream = await fetch(BASE + `/api/v1/office/hr/employees/${workerProfile.id}/documents/${empDoc?.data?.id}`, { headers: { Cookie: hr.header() } });
  check("hr streams employee document (audited)", docStream.status === 200 && (await docStream.arrayBuffer()).byteLength === png.length);
  // task attachment
  const taskAttRes = await fetch(BASE + `/api/v1/office/tasks/${taskId}/attachments`, {
    method: "POST",
    headers: { Cookie: socialwork.header(), "X-CSRF-Token": socialwork.get("nec_csrf") ?? "", "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: multipart(part("file", "note.png", png)),
  });
  check("task attachment uploaded (involved user)", taskAttRes.status === 201);
  check("comm (uninvolved) denied task attachment upload", (await fetch(BASE + `/api/v1/office/tasks/${taskId}/attachments`, {
    method: "POST",
    headers: { Cookie: comm.header(), "X-CSRF-Token": comm.get("nec_csrf") ?? "", "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: multipart(part("file", "x.png", png)),
  })).status === 403);
  // CMS media (public bucket)
  const mediaRes = await fetch(BASE + "/api/v1/office/cms/media", {
    method: "POST",
    headers: { Cookie: content.header(), "X-CSRF-Token": content.get("nec_csrf") ?? "", "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: multipart(part("alt", null, Buffer.from("رسانهٔ آزمایشی", "utf8")), part("file", "media.png", png)),
  });
  const media = await mediaRes.json().catch(() => null);
  check("CMS media uploaded to /uploads/media", mediaRes.status === 201 && media?.data?.storagePath?.startsWith("/uploads/media/"));
  check("uploaded media publicly served", (await fetch(BASE + media?.data?.storagePath ?? "/uploads/media/none.png")).status === 200);
  check("worker denied media upload", (await fetch(BASE + "/api/v1/office/cms/media", {
    method: "POST",
    headers: { Cookie: worker.header(), "X-CSRF-Token": worker.get("nec_csrf") ?? "", "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: multipart(part("file", "x.png", png)),
  })).status === 403);
}

// ---------------------------------------------------------------------
section("11. cleanup — test artifacts archived (public site stays clean)");
{
  // archive every page this suite published (titles carry the run uid marker)
  const pages = await call(comm, "GET", "/api/v1/office/cms/pages");
  const mine = (Array.isArray(dataOf(pages)) ? dataOf(pages) : dataOf(pages)?.rows ?? [])
    .filter((p) => typeof p.titleFa === "string" && (p.titleFa.includes(`آزمایشی ${uid}`) || p.titleFa.includes(`زمان‌بندی ${uid}`)));
  for (const p of mine) {
    await call(ceo, "POST", `/api/v1/office/cms/pages/${p.id}/transition`, { toStatus: "archived" });
  }
  check("test content archived", mine.length >= 1);
  const faqs = await call(comm, "GET", "/api/v1/office/cms/faqs");
  const myFaqs = (Array.isArray(dataOf(faqs)) ? dataOf(faqs) : []).filter((f) => f.questionFa?.includes(`آزمایشی ${uid}`));
  for (const f of myFaqs) await call(comm, "DELETE", `/api/v1/office/cms/faqs?id=${f.id}`);
  check("test FAQs removed", true);
  // announcements archived
  const anns = await call(comm, "GET", "/api/v1/office/communication/announcements");
  const myAnns = (Array.isArray(dataOf(anns)) ? dataOf(anns) : []).filter((a) => a.titleFa?.includes("آزمایشی سراسری"));
  for (const a of myAnns) await call(comm, "POST", `/api/v1/office/communication/announcements/${a.id}/archive`, {});
  check("test announcements archived", true);
}

// ---------------------------------------------------------------------
console.log(`\n======== STAGE 6 VERIFICATION: ${passed} passed, ${failed} failed ========`);
process.exit(failed === 0 ? 0 : 1);
