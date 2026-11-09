# DEPLOYMENT — Noor Ehsan Fatemi Charity Management System

> **Status:** v1.0 (Stage 7 production-readiness pass). Platform go-live runbook sections
> (custom domain, PSP switch) remain gated on the owner's Stage-11 decisions (OD-01, §5).

## 1. Current Topology (verified Stage 0, re-verified Stage 7)

| Component | Detail |
|---|---|
| Runtime | Next.js 16 standalone (`output:"standalone"`), bun runtime, node v24.22.2 / bun 1.3.14 |
| Process | App listens on `localhost:3000` in the sandbox |
| Edge | Platform-managed Caddy (`Caddyfile`, listens `:81`) reverse-proxying to `:3000`; Caddy overwrites `X-Forwarded-For` (rate-limit identity is trustworthy only behind this edge — block direct `:3000` exposure in production) |
| Database | SQLite `db/custom.db` via Prisma (`DATABASE_URL` in `.env`; **git-untracked** since Stage 7) |
| Public assets | `public/` + `public/site/` (static website mirror v1.2.0; D-003 frozen-asset list) |
| Build | `bun run build` → `.next/standalone` (copies `public/` + static chunks in; see `package.json`) |
| Health | `GET /api/health` (shallow) · `GET /api/health?deep=1` (pings SQLite) — 200 ok / 503 degraded, `Cache-Control: no-store` |

**Live deployments:**

| URL | What it is | Version |
|---|---|---|
| https://noor-ehsan-fatemi.space-z.ai | Named deployment of this repo (canonical public website) | website v1.2.0 (`app-version` meta) |
| https://noor-ehsan-fatemi-ksbe.zai-ai.site | Legacy first-generation SSR app (source lost) | unversioned base |

Deployment = platform snapshot of this repository; every stage must leave the repo
deployable (ROADMAP §0 exit checklist includes a live-site regression probe).

## 2. Environment & Configuration

| Key | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | SQLite path (`file:./db/custom.db`) | required |
| `NEC_PUBLIC_BASE_URL` | Absolute origin used in outbound reset/verify links | *(unset in dev; SET in production)* |
| `NEC_RL_MUTATING` / `NEC_RL_READ` / `NEC_RL_AUTH` | Rate-limit buckets per minute (verification suites run with 1200) | 60 / 240 / 30 |
| `NEC_DB_QUERY_LOG` | Set `1` to log every SQL statement (debugging only — heavy) | off |
| `NEC_BOOTSTRAP_ADMIN_EMAIL` / `_PHONE` / `_PASSWORD` | First SUPER_ADMIN bootstrap (change the password at first login) | seeded default |
| `NEC_TIMEZONE` / `NEC_CURRENCY` | `Asia/Tehran` / `TOMAN` (display) | defaults |
| `NEC_LOCKOUT_*`, `NEC_PASSWORD_MIN_LENGTH`, `NEC_VERIFY_EMAIL_MIN`, `NEC_RESET_MIN` | Security tuning (see `src/lib/config.ts`) | OWASP-aligned defaults |
| `NEC_EMAIL_TRANSPORT` / `NEC_SMS_TRANSPORT` | `console` (default) or `provider` — provider credentials live in `/office/settings` (write-only secrets, D-032) | `console` |

**Secrets policy (Stage 7):** runtime secrets (gateway keys, provider credentials) are stored
in the `SystemSetting` registry and are **write-only** — masked on every read, never echoed by
any API, changes audited. `.env` and `db/` are git-ignored; the live database never enters
version control.

## 3. Constraints

- The website (mirror, and later the absorbed app routes) must be served at the **domain
  root** — all asset paths are absolute (`/...`). Sub-path hosting is unsupported.
- Single process, single SQLite file → all data lives under `/home/z/my-project` (sandbox
  persistence area). Backups must cover `db/` **and** `storage/private/`.
- Iran accessibility (D-006): no third-party origins — CSP `default-src 'self'`, no CDN
  fonts/scripts. Keep this invariant in any hosting change.

## 4. Backup & Recovery (operational since Stage 7)

**Backup.** `scripts/backup_db.sh [OUT_DIR]`:

- Uses SQLite's online backup (`VACUUM INTO`) — a consistent, compacted snapshot taken while
  the app runs (live-file copies are corrupt-prone and forbidden).
- Runs `PRAGMA integrity_check` on the snapshot; exits non-zero on corruption.
- Retention: keeps the newest `BACKUP_KEEP` (default 14) snapshots, prunes older.
- Optional: env `NEC_BACKUP_URL` + `NEC_BACKUP_TOKEN` posts a `BackupLog` record so
  `/office/monitoring` shows the run (best-effort).
- Schedule externally (cron / systemd timer / host panel): **daily 03:30 Asia/Tehran** +
  before every deploy. Suggested crontab:
  `30 3 * * * /home/z/my-project/scripts/backup_db.sh >> /var/log/nec-backup.log 2>&1`

**Private documents.** `storage/private/` is outside the DB — archive it separately:
`tar -czf backups/storage-$(date -u +%Y%m%d).tgz storage/private/` (same schedule; retention 30).

**Restore (rehearsed procedure).**

1. Stop the app process.
2. `cp backups/custom-<STAMP>.db db/custom.db` (replace the live file; keep the failed file
   for forensics if restoring after corruption).
3. `prisma db push --skip-generate` (no-op when schema matches) and start the app.
4. Verify: `GET /api/health?deep=1` → `database: ok`; log in on `/office/login`; spot-check
   `/office/finance` balances against the last TransparencySnapshot before the incident.
5. RPO 24 h (nightly) + RTO ≈ 10 min. For tighter RPO, run the backup script hourly — SQLite
   `VACUUM INTO` of this DB size (~12 MB) takes < 2 s.

**Database migrations.** Schema changes ship as `prisma/schema.prisma` edits applied with
`bunx prisma db push` (the repo does not use numbered SQL migrations; `prisma/migrations/`
holds the historical baseline). Procedure: back up → `bunx prisma db push` → restart →
health check. `bun run db:seed` re-applies idempotent demo fixtures (never run on production
data you intend to keep pristine — it creates demo accounts).

## 5. Logging & Monitoring

- **In-app:** `/office/monitoring` (permission `system.health.view`) — security window,
  integration health (gateway/SMS/email modes + last results), system health (uptime, DB
  size, task backlog, 24 h audit volume), background JobRun history with manual triggers
  (`monitor.job.run`), backup roll-up. `/office/audit` is the row-level audit explorer.
- **Probe:** wire an external uptime monitor to `GET /api/health?deep=1` every 60 s
  (alert on `status != "ok"` or 503).
- **Application logs:** stdout JSON lines (`api_error`, `audit_write_failed`,
  `sms_console`/`email_console` transports). Ship stdout to the platform log collector.
- **Error reporting:** unhandled route errors return `{ok:false, requestId}` and log
  server-side with the same requestId — correlate from the client toast + server log.

## 6. Security Configuration (Stage 7 hardening baseline)

- Headers: `X-Frame-Options: DENY`, CSP `default-src 'self'` (`unsafe-eval` dev-only),
  HSTS `max-age=63072000; includeSubDomains` (enforced when TLS terminates at the edge),
  `X-Content-Type-Options: nosniff`, `Permissions-Policy` locked, `Referrer-Policy` strict.
- Sessions: DB-backed opaque tokens (SHA-256 hashed), portal-scoped cookies
  (`nec_pub` / `nec_office`, httpOnly, SameSite=Lax, secure in production), office 8 h idle /
  12 h absolute, public 30 d sliding / 60 d absolute, lockout 5 → 15 min exponential.
- CSRF: double-submit on every mutating route (including shop checkout).
- Argon2id password hashing (m=19456, t=2, p=1) with transparent re-hash on parameter drift.
- Auth tokens (reset/verify) NEVER appear in production HTTP responses; they flow through
  the communication seam (`OutboundMessage`).
- Full rationale + findings ledger: see `docs/SECURITY.md`.

## 7. Production Environment Checklist (go-live gate)

1. [ ] `NEC_PUBLIC_BASE_URL` set to the production origin (reset/verify links).
2. [ ] TLS at the edge (Caddy → ACME) + `Strict-Transport-Security` honored end-to-end.
3. [ ] Bootstrap admin password changed; seeded demo accounts (`@noorehsan.local`) disabled
       or deleted; all `.local` invitations revoked.
4. [ ] `payment.gateway_enabled` setting reviewed — real PSP credentials configured under
       `/office/settings` (write-only) or gateway explicitly disabled (OD-01 pending).
5. [ ] SMS/email transports: provider credentials configured (D-033 seam) or documented
       console-only mode accepted by the owner (OD-04/OD-05 pending).
6. [ ] `db/` + `.env` confirmed git-untracked; host-level file permissions set (app user only).
7. [ ] Nightly backup cron installed + one restore rehearsed on staging data (§4).
8. [ ] Uptime monitor pointed at `/api/health?deep=1`.
9. [ ] Rate-limit envs at production values (not the verification-suite elevation).
10. [ ] `bun run build` + full test suite green on the deploy candidate
       (`bun test` + `scripts/stage{1..7}_verify.mjs` against a staging server).
11. [ ] `/office/monitoring` zero failing JobRuns; outbox drained or explicitly parked.
12. [ ] First TransparencySnapshot published and reconciled against the finance dashboard.

## 8. Rollback

Platform redeploy of the previous repository snapshot (the platform keeps deploy history).
Data rollback = restore the pre-deploy backup (§4) — never edit history tables by hand
(producer ledger, allocations, audit log are append-only by design).
