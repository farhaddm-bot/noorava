# SECURITY ARCHITECTURE

> **Status:** Stage 1 (implemented per owner's STAGE 1 prompt, 2026-11-09). Implements SPEC §9
> (security & privacy) as concrete mechanisms — §2 AuthN, §3 AuthZ, the CSRF/rate-limit/
> lockout columns of §4, §7 headers, §8 logging/audit are **live code** now
> (`src/lib/auth/*`, `src/lib/http.ts`, `src/proxy.ts`, `next.config.ts` headers);
> uploads (§6) arrive with Stage 3 documents, payments (§9) with Stage 6.
> Cross-refs: `RBAC_MATRIX.md` (who may do what), `DATA_MODEL.md` §4 (data classification),
> `API_SPECIFICATION.md` (transport contract), `TECHNICAL_ASSESSMENT.md` §8 (known risks).
> Implementation deltas vs Stage 0 wording: password hashing = argon2id m=19 MiB t=2 p=1
> (as designed); rate limits are config-tunable (`NEC_RL_*`, defaults auth 30/min per IP +
> 10/min per identity, mutating 60, reads 240) — per-identity + per-account lockout carry
> the brute-force burden for shared office NAT; MFA = RFC 6238 TOTP (SHA-1/6-digit/30s),
> verified against RFC test vectors; email/SMS verification tokens are single-use with
> console transport until a provider is chosen (OD-04/OD-05).

## 1. Threat Model (summary)

Assets in order of sensitivity: **A1** beneficiary P3 data (identity, medical, family,
hardship) and their documents; **A2** financial integrity (ledger, payments, donations);
**A3** donor/employee PII; **A4** platform availability & content. Principal threats:
credential stuffing/brute force on both portals, privileged misuse by staff, session
theft (XSS/network), payment replay/forgery, data exfiltration via exports/logs, public
site defacement via content injection, and accidental P3 leakage through URLs, logs, or
public APIs.

## 2. Authentication (AuthN)

| Control | Design |
|---|---|
| Password storage | **argon2id** (memory-hard, per OWASP params); re-hash on login when params change |
| Password policy | min length 10, breach-list check (local list), no composition theater; strength meter |
| Sessions | DB-backed (`SESSION`), portal-scoped cookies `nec_pub` / `nec_office`, `HttpOnly + Secure + SameSite=Lax`; opaque 256-bit token, only `tokenHash` stored |
| Lifetime | office: 8h idle / 12h absolute; public: 30d sliding with rotation on privilege events; rotation on login |
| Revocation | per-session (user menu) + bulk (role removal, password change revokes other sessions); revocation is a DB write → effective on next request |
| Brute force | per-account lockout (5 fails → 15 min, exponential), per-IP rate limit (5/min), generic error text (no user enumeration), fake-hash compare for unknown accounts (timing parity) |
| Registration | email+password v1 (verified via confirmation token); phone-OTP reserved (OD-03) |
| Office login | requires password **and** active `StaffMembership`; no public-session upgrade path to office |
| Secrets | env-only (`.env`, never committed); session signing keys rotated per deploy with forced re-login |

## 3. Authorization (AuthZ)

- Deny-by-default; single `requirePermission()` service used by **every** API route and
  server component; scopes (`global`/`department`/`assigned`/`own`) compile into query
  WHERE clauses — scope bypass via query params is impossible by construction.
- Portal isolation: cookies are audience-tagged; an office route rejects a public session
  even if the underlying identity holds staff roles, and vice versa.
- Separation of duties enforced in services (creator≠approver pairs — RBAC §6) plus
  regression tests asserting denial.
- Mutating permission checks are audit-logged **including denials** (actor, permission,
  resource, requestId).

## 4. Input & Injection Defense

| Vector | Defense |
|---|---|
| SQL injection | Prisma parameterized queries exclusively; no raw string SQL; identifiers whitelisted for sort/filter mapping |
| XSS | React auto-escaping; rich text (content pages) sanitized server-side (allowlist); CSP headers (§7); no `dangerouslySetInnerHTML` without sanitizer review |
| CSRF | `SameSite=Lax` + double-submit token (`X-CSRF-Token`) on all non-GET state-changing requests; gateway callbacks are signature-verified, not cookie-authed |
| Path traversal | storage keys generated server-side (UUID paths); user-supplied filenames never used in paths |
| Upload attacks | MIME sniffing + extension allowlist (pdf/jpg/png/webp/xlsx/docx), size caps, image re-encode, SVG blocked for beneficiary docs, AV scan hook (stub until engine decided — flagged OD-12) |
| SSRF | no user-supplied URLs fetched server-side (v1 has none — kept as an invariant) |
| Mass assignment | zod strict schemas; services whitelist assignable fields |

## 5. Data Protection (per classification, DATA_MODEL §4)

| Class | Mechanisms |
|---|---|
| P0 public | integrity only (published via review workflow) |
| P1 internal | office session + permission; masked from public payloads by construction (separate serializers) |
| P2 personal | permission + **field-level gate** (`SensitiveField` decorator): lists return masked values; unmask is a distinct permission + audit event |
| P3 highly sensitive | P2 controls **plus**: documents & backups encrypted at rest (AES-256-GCM, key from env/KMS-managed file, key rotation documented); per-read access logging; auditor default-masked; never in URLs (opaque IDs only), never in logs, never in exports without `*.export` |

Additional rules: beneficiary names never appear in public case stories (site already uses
initials/anonymized narratives — keep); contact data shown in office lists is truncated by
default; data subject rights flow through `DataRequest` [19].

## 6. File & Document Security

- All uploads → private storage root outside `public/` (e.g. `storage/private/`), random
  object keys, DB metadata row (`BeneficiaryDocument`/`CaseDocument`/`MediaAsset`).
- Access via authorized streaming endpoint only (`GET …/documents/{docId}`) — checks
  permission, scope, and logs the read for P3.
- Downloads set `Content-Disposition: attachment; filename="<server-generated>"`,
  `X-Content-Type-Options: nosniff`, short-lived signed tokens for inline previews.

## 7. Transport & Headers

TLS terminates at the platform edge (Caddy); HSTS assumed at edge. App sets:
`Content-Security-Policy` (default-src 'self'; no third-party origins — Iran-accessibility
invariant D-006), `X-Content-Type-Options: nosniff`, `Referrer-Policy:
strict-origin-when-cross-origin`, `X-Frame-Options: DENY` (office), minimal
`Permissions-Policy`. `Strict-Transport-Security` enabled when custom domain lands (Stage 11).

## 8. Logging, Audit & Monitoring

- Structured logs (English, JSON): level, msg, requestId, actorId, route, latency;
  **scrubbers** drop P2/P3 patterns (national IDs, phones, emails, tokens) — scrubber has
  tests with real-shaped samples.
- `AuditLog` (append-only): every guarded mutation + denials + P3 reads + auth events
  (login success/fail, logout, revoke, lockout). Nobody may edit/delete audit rows
  (enforced in service layer; DB file integrity protected by backups + hashes).
- Alerts (log-based, Stage 11 runbook): lockout spikes, denial spikes, off-hours ledger
  postings, export bursts, failed gateway verifications.

## 9. Payments Security

- Server-side verify only — client results are never trusted; gateway callback verified by
  signature/authority round-trip before posting ledger entries (mock adapter replicates the
  contract; real PSP when credentials arrive — D-007, OD-01).
- Idempotency keys mandatory; replays return the original result (`API_SPECIFICATION` §7).
- No card data touches the platform (gateway redirect model); test card never documented as
  a "feature" in office UI; mock mode explicitly labeled in UI and logs.

## 10. Backups, Recovery & Continuity

- Nightly encrypted snapshot of `db/custom.db` (`VACUUM INTO`) + private documents tar;
  off-sandbox copy when the platform provides object storage (OD-13); retention 30 daily /
  6 monthly; **restore rehearsed before go-live** (Stage 11 runbook).
- Recovery objectives: RPO 24h, RTO 4h (charity-scale); ledger rebuildable from migrations
  + backups (D-009); audit log is part of every backup set.

## 11. Secure Development Lifecycle

- Dependency audit each stage (`bun audit`-equivalent) + lockfile discipline.
- Security regression checklist per stage exit (ROADMAP §0): negative tests for every
  guarded route/API, auth-event audit coverage, scrubber tests, upload rejection tests.
- Code review rule: any new route ships with its permission test in the same PR.
- Penetration-style self-check (auth bypass, IDOR on opaque IDs, scope-filter bypass,
  upload bypass, replay) executed in Stage 11 before go-live sign-off.


---

## §14 Stage 6 security additions

- **Write-only secrets (D-032):** settings marked `isSecret` in the code registry are
  returned masked (`••••••••`) on EVERY read — including to `system.settings.manage`
  holders — with only a `configured` flag; plaintext never re-crosses a read path and
  changes are audited as facts (configured true/false), never values. Rotation = write a
  new value.
- **HR P3 boundary:** `Employee.baseSalaryToman` is stripped from list payloads and
  masked on detail without `employee.salary.view`; each unmasked read writes
  `employee.salary.viewed` audit. Salary values never enter the append-only employment
  history (kind only). Employee documents stay in private storage with checksums.
- **CMS publish SoD (D-031):** the author/last editor cannot approve or publish their own
  revision; the public surface reads only published rows from `public-cms.service` —
  drafts/archived are unreachable regardless of route bugs; editing a published page
  demotes it to draft.
- **Communication guardrails:** user preference matrices cannot mute the in-app channel;
  provider transports log delivery state (attempts, provider response, error) rather than
  swallowing failures; scheduled messages dispatch only via the authorized runner.
- **Task actor rule:** only creator/assignee/escalation-target (or `task.close` holders)
  drive status/priority; comments notify participants without leaking other users' data.
- **Monitoring exposure:** `system.health.view` gates the whole console (auditor holds it
  read-only); job runners require `monitor.job.run` and every run lands in `JobRun` with
  actor attribution; backups are an ops-recorded log, not an execution surface.
