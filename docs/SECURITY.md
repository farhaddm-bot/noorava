# SECURITY — Noor Ehsan Fatemi Charity Management System

> **Status:** v1.0 (Stage 7 security audit + hardening). This document is the security
> reference: architecture, enforced invariants, audit findings and their dispositions.

## 1. Identity & Authentication

| Control | Implementation |
|---|---|
| Password storage | Argon2id (m=19456 KiB, t=2, p=1 — OWASP), uniform-cost dummy verify for unknown accounts (no user enumeration) |
| Parameter drift | `needsRehash()` on login transparently re-hashes legacy hashes (S7) |
| Policy | ≥ 10 chars, letters + digits; no composition theater (no forced rotations) |
| Sessions | DB rows, opaque 256-bit tokens, only SHA-256 hashes stored; portal-scoped cookies `nec_pub` / `nec_office` (httpOnly, SameSite=Lax, `secure` in production) |
| Lifetimes | Office 8 h idle / 12 h absolute; public 30 d sliding / 60 d absolute; idle window slides on activity |
| Rotation & revocation | New session row per login; logout revokes; password change/reset revokes ALL sessions across portals; users can revoke devices from `/account/security`; role changes take effect on the next request (verified) |
| Lockout | 5 failures → 15 min exponential → 24 h cap, per-credential, counters reset on success |
| Rate limiting | Sliding-window per-IP (auth 30/min, mutating 60/min, read 240/min) + per-identity auth bucket 10/min; in-memory store (R-09: single-process deployment — acceptable, documented) |
| MFA | Optional TOTP (RFC 6238, ±1 step), constant-time comparison (S7), enrollment with password confirmation on disable |
| Portal separation | One login endpoint with `portal` field; office logins REQUIRE an active `StaffMembership`; session rows are portal-tagged; cross-portal cookie use → `PORTAL_MISMATCH` |
| Auth token delivery | Reset/verify tokens are NEVER returned in production HTTP responses — delivered via the communication seam (`OutboundMessage`, console transport logs server-side; provider plugs in via D-033). Dev-only responses are explicitly gated on `!isProd` (S7-01) |

## 2. Authorization (RBAC)

- **Deny-by-default engine** (`src/lib/auth/rbac.ts` + `guards.ts`): every office API route
  calls `authenticateOffice()` + `requirePermissionApi()` (233/254 route files guard; the
  21 unguarded routes are by-design public: auth bootstrap, public catalog/content,
  HMAC-verified payment callbacks, token-based invitation acceptance — each re-verified in
  Stage 7).
- Every permission denial is audit-logged (`access.denied`).
- **Scope enforcement:** role assignments carry `scopeType/scopeId`; producer portal reads
  are filtered to `producerId ∈ scoped`; sponsor reps to their sponsor; case lists to
  department scope where applicable. Cross-scope reads are denied and audited.
- **SoD gates (business-critical):** creator ≠ approver (finance transactions, disbursements,
  CMS review/publish, payouts, refunds); CEO L2 above configurable thresholds; payout payer
  ≠ approver ≠ creator; CMS author can never approve/publish own revision (D-031);
  transparency publisher ≠ approver (D-029).
- **Sensitive data (P3):** beneficiary health/social fields + national ID masked without
  dedicated permission; salary fields require `employee.salary.view` and every unmasked read
  is audited; salary never persisted in employment history.
- **Task attachments** are association-checked (attachment id must belong to the task id in
  the URL — S7-05).

## 3. Input & Output Safety

| Vector | Posture |
|---|---|
| XSS | Zero `dangerouslySetInnerHTML` in application code; CMS bodies render as React text nodes; no raw HTML from users. CSP `default-src 'self'`, `script-src 'self' 'unsafe-inline'` (`unsafe-eval` dev-only, S7-04), `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'` |
| SQL injection | Prisma parameterized everywhere; the only `$executeRawUnsafe` call sites (inventory atomic decrements) use bind parameters built from DB row ids, not user input |
| CSRF | Double-submit token (`nec_csrf` cookie + `X-CSRF-Token` header) enforced on ALL mutating routes including shop checkout (S7-03); session cookies SameSite=Lax |
| File uploads | Magic-byte sniffing (PDF/JPEG/PNG/WEBP), size caps (10 MB private / 2 MB images), extension cross-check, UUID storage keys, private bucket outside `public/`, attachment-only streaming with `Content-Disposition: attachment` + `no-store`, path-traversal rejection |
| SSRF / redirects | No server-side URL fetching of user input; sandbox gateway redirects are fixed routes |
| Headers | `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` locked, HSTS 2 years (S7), no third-party origins (D-006) |
| Secrets | `SystemSetting` registry: write-only secrets masked on every read; audits record only a "configured" boolean; non-editable registry entries rejected; `.env`/`db/` git-untracked (S7-02) |

## 4. Logging & Audit

- Central `audit()` writer: actor, role snapshot, action, entity, before/after JSON
  (deep-redacted: password/token/secret keys → `[redacted]`, log-scrubber strips
  phones/emails/national IDs), success flag, requestId, IP, UA. **Append-only** — no
  update/delete paths exist for `AuditLog`.
- Login history is a separate `LoginHistory` table (success/reason per attempt).
- Payment callbacks: invalid signature / amount mismatch / expiry all audited with redacted
  payloads; forged callbacks redirect as rejected.
- Known limitation (documented): audit writes are best-effort (never break business flows)
  and post-commit — a committed action may theoretically lack its audit row under a DB
  outage; immutability is enforced at the application layer (no DB-level trigger).

## 5. Stage 7 Findings Ledger (audit → disposition)

| # | Severity | Finding | Disposition |
|---|---|---|---|
| S7-01 | **High** | Password-reset/email-verify tokens returned in HTTP responses whenever transport = console (the default), including production → account takeover for any known identity | **FIXED** — production never returns tokens (`!isProd` gate); delivery via communication seam; dev return preserved for testability |
| S7-02 | **High** | Live SQLite database (Argon2 hashes, PII, payments) and `.env` committed to git | **FIXED** — `git rm --cached`, `.gitignore` enforcement (`db/`, `*.db`, `storage/private/`); seed/bootstrap passwords are dev fixtures — rotate before go-live (DEPLOYMENT §7 item 3) |
| S7-03 | Medium | `POST /api/v1/shop/checkout` accepted requests without the CSRF token (inconsistent with 189 other mutating routes) | **FIXED** — `assertCsrf` enforced; client (`apiFetch`) already sends the header; regression-tested (stage7 S-A) |
| S7-04 | Medium | CSP included `unsafe-eval` in production | **FIXED** — eval only in development (React refresh); production CSP drops it |
| S7-05 | Low | Task attachment download ignored the task id in the URL (cross-task attachment fetch by any `task.view` holder) | **FIXED** — association enforced (404 on mismatch); regression-tested |
| S7-06 | Low | TOTP comparison not constant-time | **FIXED** — constant-time string compare |
| S7-07 | Low | Argon2 re-hash-on-login promised but not implemented | **FIXED** — `needsRehash` + transparent upgrade, audited |
| S7-08 | Low | No HSTS | **FIXED** — 2-year max-age + includeSubDomains (active once TLS terminates at the edge) |
| S7-09 | Medium | Rate-limit counters in-memory (reset on restart, per-process) + client IP trusts raw `X-Forwarded-For` | **ACCEPTED with conditions** — single-process deployment makes the in-memory store correct-by-scope (R-09); Caddy overwrites XFF; production must not expose `:3000` directly (DEPLOYMENT §1). Revisit when scaling horizontally |
| S7-10 | Low | `typescript.ignoreBuildErrors: true` (pre-existing technical debt: ~25 non-blocking type errors, mostly in scaffold/example files) | **ACCEPTED, tracked** — app-source errors are cosmetic unions; runtime integrity covered by 739 executed integration checks. Cleanup backlog |
| S7-11 | Info | Sandbox payment UI («بانک آینده‌نگر») is reachable by donors | **ACCEPTED by design** — documented test mode (D-018/D-020) until OD-01 PSP decision; DEPLOYMENT §7 item 4 gates go-live |
| S7-12 | Info | Public registration self-assigns `BENEFICIARY` at global scope | **ACCEPTED by design** — beneficiary self-enrollment is a product requirement; downstream data access is P3-masked and permission-gated |

## 6. Vulnerability Reporting

Report suspected vulnerabilities to the foundation's system administrator (bootstrap admin
account e-mail). Do not open public issues with reproduction details. Please include the
`requestId` shown in error responses when applicable.
