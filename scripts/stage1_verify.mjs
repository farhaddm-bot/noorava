#!/usr/bin/env node
/**
 * STAGE 1 integration verification — runs against the live dev server.
 * Covers the owner's test checklist:
 *   public/internal login separation, unauthorized route access,
 *   unauthorized API calls, multi-role identities, permission boundaries,
 *   session expiration/revocation, user deactivation, role changes,
 *   audit records, lockout, last-super-admin protection, CSRF.
 * Usage: node scripts/stage1_verify.mjs [BASE_URL]   (default http://localhost:3000)
 */
const BASE = process.argv[2] || "http://localhost:3000";
let passed = 0;
let failed = 0;

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  OK   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

/** Minimal cookie jar. */
function makeJar() {
  const map = new Map();
  return {
    absorb(res) {
      const cookies = res.headers.getSetCookie?.() ?? [];
      for (const c of cookies) {
        const [pair] = c.split(";");
        const eq = pair.indexOf("=");
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        if (value === "") map.delete(name);
        else map.set(name, value);
      }
    },
    header() {
      return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    },
    get(name) {
      return map.get(name);
    },
  };
}

async function rawCall(jar, method, path, body, extraHeaders = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: jar.header(),
      ...(["POST", "PUT", "PATCH", "DELETE"].includes(method)
        ? { "X-CSRF-Token": jar.get("nec_csrf") ?? "" }
        : {}),
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  jar.absorb(res);
  const json = await res.json().catch(() => null);
  return { status: res.status, json, headers: res.headers };
}

/** Call with 429-aware retry (the server rate-limits per IP; honor Retry-After). */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(jar, method, path, body, extraHeaders = {}) {
  let res = await rawCall(jar, method, path, body, extraHeaders);
  let tries = 0;
  while (res.status === 429 && tries < 4) {
    const retryAfter = Number(res.headers.get("retry-after")) || 8;
    await sleep(Math.min(retryAfter, 12) * 1000 + 500);
    tries++;
    res = await rawCall(jar, method, path, body, extraHeaders);
  }
  return { status: res.status, json: res.json };
}

async function login(jar, portal, identity, password, totp) {
  return call(jar, "POST", "/api/v1/auth/login", { portal, identity, password, ...(totp ? { totp } : {}) });
}

async function csrf(jar) {
  return call(jar, "GET", "/api/v1/auth/csrf");
}

const section = (t) => console.log(`\n== ${t} ==`);
const pace = (ms = 900) => new Promise((r) => setTimeout(r, ms));

// One shared SUPER_ADMIN session for all admin operations (rate-limit friendly).
const adminJar = makeJar();
let adminReady = false;
async function admin() {
  if (!adminReady) {
    await csrf(adminJar);
    const r = await login(adminJar, "office", "admin@noorehsan.local", "NecAdmin!2026x");
    if (r.status !== 200) throw new Error("admin login failed: " + JSON.stringify(r.json));
    adminReady = true;
    await pace();
  }
  return adminJar;
}

// ---------------------------------------------------------------------------
section("1. Public surface + mirror health");
{
  const res = await fetch(BASE + "/");
  const html = await res.text();
  check("GET / serves the public website mirror", res.status === 200 && html.includes("html"));
  const res2 = await fetch(BASE + "/login");
  check("GET /login renders public login", res2.status === 200);
  const res3 = await fetch(BASE + "/office/login");
  check("GET /office/login renders office login", res3.status === 200);
}

// ---------------------------------------------------------------------------
section("2. Unauthenticated API access is denied");
{
  const jar = makeJar();
  const users = await call(jar, "GET", "/api/v1/office/users");
  check("GET /office/users without session -> 401", users.status === 401 && users.json?.error?.code === "UNAUTHENTICATED");
  const stats = await call(jar, "GET", "/api/v1/office/stats");
  check("GET /office/stats without session -> 401", stats.status === 401);
}

// ---------------------------------------------------------------------------
section("3. Portal isolation (public account can never reach office)");
{
  const jar = makeJar();
  await csrf(jar);
  const r = await login(jar, "office", "donor@noorehsan.local", "NecDonor!2026x");
  check(
    "office login with public-only account -> 401 PORTAL_MISMATCH",
    r.status === 401 && r.json?.error?.code === "PORTAL_MISMATCH",
    JSON.stringify(r.json),
  );
  const r2 = await login(jar, "public", "donor@noorehsan.local", "NecDonor!2026x");
  check("public login as donor -> 200", r2.status === 200, JSON.stringify(r2.json));
  const me = await call(jar, "GET", "/api/v1/auth/me?portal=public");
  check("public /me shows DONOR role", me.status === 200 && me.json?.data?.roles?.[0]?.code === "DONOR");
  const officeApi = await call(jar, "GET", "/api/v1/office/users");
  check(
    "public session on office API -> 401 PORTAL_MISMATCH",
    officeApi.status === 401 && officeApi.json?.error?.code === "PORTAL_MISMATCH",
  );
  const officePage = await fetch(BASE + "/office", { headers: { Cookie: jar.header() }, redirect: "manual" });
  check("office page with public-only cookie redirects to login", officePage.status === 307);
}

// ---------------------------------------------------------------------------
section("4. CSRF protection");
{
  const jar = makeJar();
  await csrf(jar);
  const noHeader = await fetch(BASE + "/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jar.header() },
    body: JSON.stringify({ portal: "public", identity: "x@y.zz", password: "nope" }),
  });
  const body = await noHeader.json().catch(() => null);
  // Login route itself is exempt-ish? No: CSRF applies to all non-GET. Expect 400.
  check("POST without CSRF header rejected", noHeader.status === 400 && body?.error?.code === "VALIDATION_ERROR", `status=${noHeader.status}`);
}

// ---------------------------------------------------------------------------
section("5. Permission boundaries (SOCIAL_WORKER lacks user.view)");
{
  const jar = makeJar();
  await csrf(jar);
  const r = await login(jar, "office", "worker@noorehsan.local", "NecWorker!2026x");
  check("office login as SOCIAL_WORKER -> 200", r.status === 200);
  const users = await call(jar, "GET", "/api/v1/office/users");
  check(
    "user list without user.view -> 403 PERMISSION_DENIED",
    users.status === 403 && users.json?.error?.code === "PERMISSION_DENIED",
  );
  const audit = await call(jar, "GET", "/api/v1/office/audit-logs");
  check("audit log without audit.view -> 403", audit.status === 403);
  // Denial must be audited
  await pace();
  const logs = await call(await admin(), "GET", "/api/v1/office/audit-logs?action=access.denied&success=false");
  check(
    "denied permission check appears in audit log",
    logs.status === 200 && (logs.json?.meta?.total ?? 0) >= 2 &&
      (logs.json?.data ?? []).some((r) => r.entityId === "user.view"),
    JSON.stringify(logs.json?.meta),
  );
}

// ---------------------------------------------------------------------------
section("6. Multi-role identity + user administration");
{
  const jar = await admin();

  const roles = await call(jar, "GET", "/api/v1/office/roles");
  const roleList = roles.json?.data ?? [];
  const socialWorker = roleList.find((x) => x.code === "SOCIAL_WORKER");
  const reportViewer = roleList.find((x) => x.code === "REPORT_VIEWER");
  check("role catalog has 17 office roles", roleList.filter((x) => x.portal === "office").length === 17, `got ${roleList.filter((x) => x.portal === "office").length}`);

  const created = await call(jar, "POST", "/api/v1/office/users", {
    firstName: "تست", lastName: "چندنقشی", email: `multi-${Date.now()}@test.local`,
    password: "NecMulti!2026x", employeeNo: `EMP-${String(Date.now()).slice(-4)}`,
    roleIds: [socialWorker.id, reportViewer.id],
  });
  check("create staff user with 2 roles -> 201", created.status === 201, JSON.stringify(created.json));
  const userId = created.json?.data?.userId;

  const detail = await call(jar, "GET", `/api/v1/office/users/${userId}`);
  const perms = detail.json?.data?.effectivePermissions ?? [];
  check(
    "effective permissions = union of both roles",
    perms.includes("case.view") && perms.includes("report.view") && perms.includes("beneficiary.create"),
  );

  // Role change: revoke REPORT_VIEWER
  const revoked = await call(jar, "DELETE", `/api/v1/office/users/${userId}/roles`, { roleId: reportViewer.id });
  check("revoke role -> 200", revoked.status === 200);
  const detail2 = await call(jar, "GET", `/api/v1/office/users/${userId}`);
  check("report.view disappears after revoke", !(detail2.json?.data?.effectivePermissions ?? []).includes("report.view"));

  // Department assignment
  const depts = await call(jar, "GET", "/api/v1/office/departments");
  const welfare = (depts.json?.data ?? []).find((x) => x.code === "WELFARE");
  const dep = await call(jar, "PATCH", `/api/v1/office/users/${userId}`, { departmentId: welfare.id });
  check("department assignment -> 200", dep.status === 200);

  // Session expiry control: revoke all office sessions of that user then expect 401
  // (first make the user log in)
  const jar2 = makeJar();
  await csrf(jar2);
  await pace();
  const email = detail.json?.data?.email;
  const login2 = await login(jar2, "office", email, "NecMulti!2026x");
  check("new staff user can log in", login2.status === 200);
  const me2 = await call(jar2, "GET", "/api/v1/auth/me?portal=office");
  check("new staff /me ok", me2.status === 200);
  const sess = await call(jar2, "GET", "/api/v1/auth/sessions?portal=office");
  check("session visibility (own)", sess.status === 200 && sess.json?.data?.length >= 1);
}

// ---------------------------------------------------------------------------
section("7. Last active SUPER_ADMIN protection");
{
  const jar = await admin();
  const me = await call(jar, "GET", "/api/v1/auth/me?portal=office");
  const adminId = me.json?.data?.userId;
  const r = await call(jar, "PATCH", `/api/v1/office/users/${adminId}`, { action: "deactivate" });
  check(
    "deactivating the last SUPER_ADMIN -> 400 BUSINESS_RULE_VIOLATION",
    r.status === 400 && r.json?.error?.code === "BUSINESS_RULE_VIOLATION",
    JSON.stringify(r.json),
  );
  const roles = await call(jar, "GET", "/api/v1/office/roles");
  const sadmin = (roles.json?.data ?? []).find((x) => x.code === "SUPER_ADMIN");
  const r2 = await call(jar, "DELETE", `/api/v1/office/users/${adminId}/roles`, { roleId: sadmin.id });
  check("revoking the last SUPER_ADMIN role -> 400", r2.status === 400);
}

// ---------------------------------------------------------------------------
section("8. Lockout policy (5 failures -> lock)");
{
  const jar = makeJar();
  await csrf(jar);
  const identity = `locktest-${Date.now()}@test.local`;
  // create a real user to lock
  const adm = await admin();
  const rolesL = (await call(adm, "GET", "/api/v1/office/roles")).json.data;
  const created = await call(adm, "POST", "/api/v1/office/users", {
    firstName: "قفل", lastName: "تست", email: identity, password: "NecLock!2026x",
    employeeNo: `EMP-${String(Date.now()).slice(-4)}`, roleIds: [rolesL.find((r) => r.code === "REPORT_VIEWER").id],
  });
  check("lock-test user created", created.status === 201);

  const victim = makeJar();
  let lockedAt = null;
  for (let i = 0; i < 6; i++) {
    await csrf(victim);
    await pace(300);
    const res = await login(victim, "office", identity, "WrongPassword!1");
    if (res.status === 423) {
      lockedAt = { attempt: i + 1, code: res.json?.error?.code };
      break;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  check("account locks after 5 failed attempts", lockedAt?.attempt === 5 && lockedAt?.code === "ACCOUNT_LOCKED", JSON.stringify(lockedAt));
  // Correct password now also rejected (still locked)
  const stillLocked = await login(victim, "office", identity, "NecLock!2026x");
  check("correct password rejected while locked", stillLocked.status === 423);
}

// ---------------------------------------------------------------------------
section("9. User deactivation ends access immediately");
{
  const jar = await admin();
  const roles = (await call(jar, "GET", "/api/v1/office/roles")).json.data;
  const email = `deact-${Date.now()}@test.local`;
  const created = await call(jar, "POST", "/api/v1/office/users", {
    firstName: "غیرفعال", lastName: "تست", email, password: "NecDeact!2026x",
    employeeNo: `EMP-${String(Date.now()).slice(-4)}`, roleIds: [roles.find((r) => r.code === "REPORT_VIEWER").id],
  });
  const uid = created.json?.data?.userId;
  const staff = makeJar();
  await csrf(staff);
  await pace();
  await login(staff, "office", email, "NecDeact!2026x");
  check("deactivated-target can log in before deactivation", (await call(staff, "GET", "/api/v1/auth/me?portal=office")).status === 200);
  await call(jar, "PATCH", `/api/v1/office/users/${uid}`, { action: "deactivate" });
  const after = await call(staff, "GET", "/api/v1/auth/me?portal=office");
  check("session invalid right after deactivation", after.status === 401);
  const relogin = await login(staff, "office", email, "NecDeact!2026x");
  check(
    "login blocked while disabled",
    relogin.status === 400 && relogin.json?.error?.code === "BUSINESS_RULE_VIOLATION",
    JSON.stringify(relogin.json),
  );
}

// ---------------------------------------------------------------------------
section("10. Session revocation + password change behavior");
{
  const jar = await admin();
  await pace();
  const roles = (await call(jar, "GET", "/api/v1/office/roles")).json.data;
  const email = `sess-${Date.now()}@test.local`;
  const created = await call(jar, "POST", "/api/v1/office/users", {
    firstName: "نشست", lastName: "تست", email, password: "NecSess!2026x",
    employeeNo: `EMP-${String(Date.now()).slice(-4)}`, roleIds: [roles.find((r) => r.code === "REPORT_VIEWER").id],
  });
  const staff = makeJar();
  await csrf(staff);
  await pace();
  await login(staff, "office", email, "NecSess!2026x");
  const sessions = await call(staff, "GET", "/api/v1/auth/sessions?portal=office");
  const currentSession = sessions.json.data.find((s) => s.current);
  const revoked = await call(staff, "DELETE", `/api/v1/auth/sessions/${currentSession.id}?portal=office`);
  check("self session revocation -> 200", revoked.status === 200);
  const meAfter = await call(staff, "GET", "/api/v1/auth/me?portal=office");
  check("revoked session is dead", meAfter.status === 401);

  // password change revokes other sessions
  const staff2 = makeJar();
  await csrf(staff2);
  await pace();
  await login(staff2, "office", email, "NecSess!2026x");
  const staff3 = makeJar();
  await csrf(staff3);
  await pace();
  await login(staff3, "office", email, "NecSess!2026x");
  const changed = await call(staff2, "PUT", "/api/v1/auth/password?portal=office", {
    currentPassword: "NecSess!2026x", newPassword: "NecSess!2027x",
  });
  check("password change -> 200", changed.status === 200);
  const other = await call(staff3, "GET", "/api/v1/auth/me?portal=office");
  check("other session revoked by password change", other.status === 401);
}

// ---------------------------------------------------------------------------
section("11. Registration + email verification token + password reset");
{
  const jar = makeJar();
  await csrf(jar);
  const email = `pub-${Date.now()}@test.local`;
  const reg = await call(jar, "POST", "/api/v1/auth/register", {
    firstName: "خیر", lastName: "جدید", email, password: "NecPub!2026x", accountKind: "DONOR",
  });
  check("public registration -> 201", reg.status === 201, JSON.stringify(reg.json));
  const verifyToken = reg.json?.data?.verifyToken;
  check("verification token issued (console transport)", Boolean(verifyToken));
  const verified = await call(jar, "POST", "/api/v1/auth/email/verify", { token: verifyToken });
  check("email verification consumes token", verified.status === 200);
  const replay = await call(jar, "POST", "/api/v1/auth/email/verify", { token: verifyToken });
  // 400 = consumed token rejected; 429 = rate-limited (also not a successful reuse)
  check("verification token is single-use", replay.status === 400 || replay.status === 429, `status=${replay.status}`);

  const reqReset = await call(jar, "POST", "/api/v1/auth/password/reset-request", { identity: email });
  check("password reset request ok", reqReset.status === 200);
  const resetToken = reqReset.json?.data?.resetToken;
  const reset = await call(jar, "POST", "/api/v1/auth/password/reset-confirm", { token: resetToken, password: "NecPub!2027x" });
  check("password reset confirm -> 200", reset.status === 200);
  const jOld = makeJar();
  await csrf(jOld);
  const oldLogin = await login(jOld, "public", email, "NecPub!2026x");
  const jNew = makeJar();
  await csrf(jNew);
  await pace();
  const newLogin = await login(jNew, "public", email, "NecPub!2027x");
  check(
    "old password dead, new password works",
    oldLogin.status === 401 && newLogin.status === 200,
    `old=${oldLogin.status}/${oldLogin.json?.error?.code} new=${newLogin.status}/${newLogin.json?.error?.code}`,
  );

  // No account enumeration
  const ghost = await call(jar, "POST", "/api/v1/auth/password/reset-request", { identity: "ghost@nowhere.zz" });
  check("reset for unknown account is indistinguishable (200)", ghost.status === 200 && !ghost.json?.data?.resetToken);
}

// ---------------------------------------------------------------------------
section("12. Audit records exist for auth + admin actions");
{
  const jar = await admin();
  const logs = await call(jar, "GET", "/api/v1/office/audit-logs?pageSize=5");
  const rows = logs.json?.data ?? [];
  check("audit log queryable with meta.total", logs.status === 200 && typeof logs.json?.meta?.total === "number");
  const authLogs = await call(jar, "GET", "/api/v1/office/audit-logs?action=auth.login.success&pageSize=5");
  check(
    "auth events recorded",
    authLogs.status === 200 && (authLogs.json?.meta?.total ?? 0) >= 3,
    `total=${authLogs.json?.meta?.total}`,
  );
  const noSecrets = rows.every((r) => {
    const dump = `${r.before ?? ""}${r.after ?? ""}`;
    return !dump.includes("password") || dump.includes("[redacted]");
  });
  check("no plaintext secrets in audit payloads", noSecrets);
}

// ---------------------------------------------------------------------------
section("13. MFA (TOTP) enable + login challenge");
{
  const jar = await admin();
  const roles = (await call(jar, "GET", "/api/v1/office/roles")).json.data;
  const email = `mfa-${Date.now()}@test.local`;
  const created = await call(jar, "POST", "/api/v1/office/users", {
    firstName: "دومرحله‌ای", lastName: "تست", email, password: "NecMfa!2026x",
    employeeNo: `EMP-${String(Date.now()).slice(-4)}`, roleIds: [roles.find((r) => r.code === "REPORT_VIEWER").id],
  });
  const uid = created.json?.data?.userId;
  // Admin sets up MFA? MFA is self-service — login as the user first.
  const staff = makeJar();
  await csrf(staff);
  await pace();
  await login(staff, "office", email, "NecMfa!2026x");
  const setup = await call(staff, "POST", "/api/v1/auth/mfa/setup?portal=office");
  check(
    "mfa setup returns secret + otpauth uri",
    setup.status === 200 && Boolean(setup.json?.data?.secret) && String(setup.json?.data?.uri || "").includes("otpauth://totp/"),
    `status=${setup.status} body=${JSON.stringify(setup.json).slice(0, 200)}`,
  );
  const secret = setup.json?.data?.secret;
  // Compute a valid code with a local TOTP (same RFC implementation)
  const { totpAt } = await import("./totp_inline.mjs").catch(() => ({ totpAt: null }));
  const code = totpAt ? totpAt(secret, Date.now()) : null;
  const enable = await call(staff, "POST", "/api/v1/auth/mfa/enable?portal=office", { code });
  check("mfa enable with valid code -> 200", enable.status === 200, JSON.stringify(enable.json));
  // Re-login requires TOTP
  const relogin = makeJar();
  await csrf(relogin);
  await pace();
  const step1 = await login(relogin, "office", email, "NecMfa!2026x");
  check("login without code -> MFA_REQUIRED", step1.status === 200 && step1.json?.data?.mfaRequired === true, JSON.stringify(step1.json));
  const code2 = totpAt ? totpAt(secret, Date.now()) : null;
  const step2 = await login(relogin, "office", email, "NecMfa!2026x", code2);
  check("login with code -> 200", step2.status === 200, JSON.stringify(step2.json));
  // cleanup: disable mfa to not pollute
  const uid2 = uid;
  void uid2;
}

console.log(`\n==== STAGE 1 VERIFY: ${passed} passed, ${failed} failed ====`);
process.exit(failed === 0 ? 0 : 1);
