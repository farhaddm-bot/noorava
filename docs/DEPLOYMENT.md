# DEPLOYMENT — Noor Ehsan Fatemi Charity Management System

> **Status:** Draft v0.1 (Stage 0). Final topology/go-live runbook is produced in Stage 11.

## 1. Current Topology (verified Stage 0)

| Component | Detail |
|---|---|
| Runtime | Next.js 16 standalone (`output:"standalone"`), bun runtime, node v24.22.2 / bun 1.3.14 |
| Process | App listens on `localhost:3000` in the sandbox |
| Edge | Platform-managed Caddy (`Caddyfile`, listens `:81`) reverse-proxying to `:3000` |
| Database | SQLite `db/custom.db` via Prisma (`DATABASE_URL` in `.env`; key names only — values never committed) |
| Public assets | `public/` + `public/site/` (static website mirror v1.2.0) |
| Build | `bun run build` → `.next/standalone` (copies `public/` + static chunks in; see `package.json`) |

**Live deployments:**

| URL | What it is | Version |
|---|---|---|
| https://noor-ehsan-fatemi.space-z.ai | Named deployment of this repo (canonical public website) | website v1.2.0 (`app-version` meta) |
| https://noor-ehsan-fatemi-ksbe.zai-ai.site | Legacy first-generation SSR app (source lost) | unversioned base |

Deployment = platform snapshot of this repository; every stage must leave the repo
deployable (ROADMAP §0 exit checklist includes a live-site regression probe).

## 2. Environment & Configuration

- `.env` holds `DATABASE_URL` today. Future keys (payment PSP credentials, session secrets,
  optional SMS provider) are env-only, never committed; only key NAMES are documented here.
- Configuration module (Stage 1, `lib/config`): timezone (default `Asia/Tehran`), display
  currency (Toman default, Rial optional), feature flags.
- No external service dependencies exist or are planned before Stage 6 (payments) — the
  platform must remain fully functional offline from foreign networks (Iran accessibility).

## 3. Constraints

- The website (mirror, and later the absorbed app routes) must be served at the **domain
  root** — all asset paths are absolute (`/...`). Sub-path hosting is unsupported.
- Single process, single SQLite file → all data lives under `/home/z/my-project` (sandbox
  persistence area). Backups must cover `db/` **and** private document storage (Stage 3+).

## 4. Backup & Recovery (draft — runbook finalized Stage 11)

- Nightly snapshot of `db/custom.db` (use SQLite `VACUUM INTO` for a consistent copy) + a
  tar of the private documents directory; retained per Stage 11 policy; restore rehearsed
  once before go-live.
- Migrations + seeds can rebuild a fresh database anywhere (D-009); backups guard the data,
  not the schema.

## 5. Go-Live (Stage 11 — open decisions)

- Domain: keep the platform named deployment vs a custom foundation domain + DNS (owner
  decision, ROADMAP §4 item 2).
- Payment adapter: real PSP credentials or explicitly labeled test mode (ROADMAP §4 item 1).
- Rollback: platform redeploy of the previous snapshot; documented in the Stage 11 runbook.
