# ARCHITECTURE — Noor Ehsan Fatemi Charity Management System

> **Status:** v0.3 (Stages 1–6 implemented, 2026-11-09). The §2.1 layer map now exists as code:
> `src/lib/auth|http|log|errors|jalali|money|config`, `src/modules/identity/*`,
> `src/app/api/v1/**`, `src/app/office/**`, `src/app/(account)/**`; the edge pre-filter is
> `src/proxy.ts` (Next 16 renamed middleware → proxy). D-003 fix live in `next.config.ts`.
> Companions: `TECHNICAL_ASSESSMENT.md` (as-is evidence), `WEBSITE_ANALYSIS.md`
> (product/brand reference), `BOUNDED_CONTEXTS.md` (domain decomposition — the module map
> in §2.1 mirrors its 20 contexts), `DATA_MODEL.md` (data), `SECURITY_ARCHITECTURE.md`
> (security), `UI_UX_ARCHITECTURE.md` (presentation), `NAVIGATION_AND_ROUTING.md` (routes),
> `API_SPECIFICATION.md` (contracts), `DECISIONS.md` (rationale).

## 1. As-Is (verified Stage 0)

```
Caddy edge (:81, platform-managed)
  └─ reverse_proxy localhost:3000
      └─ Next.js 16 standalone (this repo)
          ├─ beforeFiles rewrites -> public/site  (static mirror of public website v1.2.0)
          ├─ template app routes (unused, hello-world API only)
          └─ Prisma -> SQLite db/custom.db (empty template models)
Deployments:
  - https://noor-ehsan-fatemi.space-z.ai      (named deployment — LIVE, website v1.2.0)
  - https://noor-ehsan-fatemi-ksbe.zai-ai.site (legacy SSR app — original source lost)
```

The interactive public features (cart, test gateway, five help forms) are client-side
simulations inside the mirror; nothing server-side exists yet.

## 2. Target Architecture (modular monolith)

One deployable Next.js application serving: the public website, the public portal, the
internal office portal, and the JSON API. Layered like Clean Architecture, pragmatic for a
single-team monolith.

### 2.1 Layers

```
src/
├─ app/                          # thin routing layer only
│  ├─ (public)/…                 # public website + portal routes  (/, /login, /register, /account, /shop, /donate, /transparency, …)
│  ├─ /office/…                  # internal portal (login + dashboard + domain pages)
│  └─ /api/…                     # JSON API (English contracts, Persian messages allowed in errors' userMessage)
├─ modules/                      # domain layer — the heart of the system
│  ├─ identity/                  # users, credentials, sessions, roles, permissions, audit
│  ├─ beneficiaries/             # همراهان نور + documents + families
│  ├─ cases/                     # support cases + approvals + assistance allocation
│  ├─ donors/                    # donors (individual/corporate) + sponsorships
│  ├─ donations/                 # donations, recurring pledges, campaigns
│  ├─ finance/                   # double-entry ledger (D-025), approvals, disbursements,
│  │                             # bank reconciliation, transparency pipeline, auditor
│  ├─ empowerment/               # programs + enrollment
│  ├─ catalog/                   # producers + products (publish workflow)
│  ├─ inventory/                 # stock + append-only movements + production
│  ├─ orders/                    # cart, orders, status history, shipments
│  ├─ payments/                  # gateway adapter interface + mock/real adapters
│  ├─ org/                       # departments, positions, employees
│  ├─ communication/             # announcements, notifications, contact inbox
│  └─ analytics/                 # reporting/aggregation services
│     each module: service.ts (business rules) · repository.ts (Prisma access)
│                   validators.ts (zod) · types.ts · events (audit hooks)
└─ lib/                          # cross-cutting infrastructure
   ├─ auth/ (session, passport-scope, requirePermission)
   ├─ audit/ · log/ (structured, English)
   ├─ jalali/ (date conversion/format) · money/ (Toman/Rial)
   ├─ config/ (timezone, currency, features) · errors/ (typed hierarchy)
   └─ test/ (fixtures, builders)
```

Rules: routes and components may only call module services; services own transactions and
invariants; repositories are the only Prisma touchpoints; cross-module access goes through
the target module's service (no cross-module Prisma reaches). `DATA_MODEL.md` documents the
schema per stage; `API_SPECIFICATION.md` the contracts.

### 2.2 Dual-portal session model (per SPEC §4)

- One identity table; separate sessions per portal: cookie names `nec_pub` (public) and
  `nec_office` (internal), independent expiry, revocation lists, and audience tags.
- `/office/login` additionally requires an active `StaffMembership` (org scope, dates) — a
  public account can never mint an office session, and vice versa.
- Every `/office/**` page and every mutating API call re-verify permission server-side;
  menu visibility is cosmetic only. CSRF: double-submit token on state-changing requests
  (final design recorded in Stage 2, D-005).

### 2.3 Data & integrity architecture

- SQLite (platform DB) with WAL + busy_timeout; explicit interactive transactions for
  multi-step operations (approvals, checkout, stock).
- Money: integer Toman; UTC Gregorian timestamps; Jalali/Persian digits only at the view
  layer (`lib/jalali`, `lib/money`).
- Financial ledger: append-only `LedgerEntry` (unique `transactionId`, idempotency key),
  corrections only as `ReversalEntry`; approvals separate creation from confirmation;
  hard deletes forbidden (SPEC §10) — archival flags instead.
- Inventory movements and order status histories are append-only tables; audits trail every
  sensitive mutation (`AuditLog`: actor, action, entity, before/after, request id).

### 2.4 Public-website transition (Stages 1–7)

- Stages 1–6: the static mirror keeps serving `/` (rewrites). App routes (`/login`,
  `/office/**`, API) live alongside; the `/_next/static` wildcard is narrowed to an explicit
  frozen asset list (D-003) so both builds coexist.
- Stage 7: public pages are rebuilt as database-driven app routes; parity checklist; the
  mirror rewrites are removed and `public/site` retired.

### 2.5 Security architecture (summary; full policies in SPEC §9)

- Argon2id/bcrypt hashing; rate limiting + lockout on auth endpoints; typed error envelope
  that never leaks internals; uploads validated (type/size) into private storage with
  authorized streaming; sensitive fields field-level gated; logs strip secrets and PII
  patterns; `AuditLog` for all guarded operations.

## 3. Deployment Topology (target at go-live — detailed in DEPLOYMENT.md)

Single Next.js standalone process behind the platform Caddy edge; named deployment
(noor-ehsan-fatemi.space-z.ai) until a custom domain decision is made (Stage 11). Backups:
nightly `db/` + private-docs snapshots with documented restore runbook. Environment
configuration via `.env` (never committed; only names documented).

---

## 4. Module catalog (as of Stage 6)

| Domain | Modules (`src/modules/*`) | API surface |
|---|---|---|
| Identity & access | identity (auth, users, RBAC, audit, notifications, search) | `/api/v1/auth/**`, `/api/v1/office/users|roles|audit-logs|invitations` |
| People & cases | people, beneficiaries, cases, documents | `/api/v1/office/people|beneficiaries|households|cases` |
| Fundraising | donations (donors, campaigns, recurring, sponsors, gateway, allocations) | `/api/v1/office/donors|donations|campaigns|recurring|sponsors|allocations|reconciliations` |
| Empowerment & production | empowerment, production | `/api/v1/office/programs|enrollments|production|producers` |
| Commerce & inventory | shop (products, orders, returns, shipping), inventory | `/shop` storefront + `/api/v1/office/products|orders|shipments|inventory` |
| Finance (Stage 5) | finance (posting, transactions, disbursements, banks, reports, transparency, findings) | `/api/v1/office/finance/**`, `/api/v1/public/transparency` |
| Organization & HR (Stage 6) | org, hr | `/api/v1/office/org/**`, `/api/v1/office/hr/**` |
| Workflow & calendar (Stage 6) | tasks, calendar | `/api/v1/office/tasks/**`, `/api/v1/office/calendar/**` |
| CMS & communication (Stage 6) | cms, communication, notifications center | `/api/v1/office/cms/**`, `/api/v1/office/communication/**`, `/api/v1/public/content` |
| Configuration & monitoring (Stage 6) | settings, monitoring, dashboard | `/api/v1/office/settings|monitoring|admin` |

Cross-cutting seams: payment gateway (D-018), shipping provider (D-024),
SMS/email transports (D-033), statement-import parsers (Stage 5), ledger posting bridges
(D-025). Decisions D-001…D-034 in `DECISIONS.md`.

## Stage 7 — Integration, hardening & production readiness

Additions on top of the Stage 0–6 architecture (all decisions recorded in SECURITY.md):

- **Security hardening (S7-01…S7-08):** auth tokens leave the system only via the
  communication seam; checkout CSRF enforced; CSP loses `unsafe-eval` in production; HSTS
  added; Argon2 re-hash on drift; TOTP constant-time; task-attachment association check;
  live DB/env removed from version control.
- **Transactional integrity (S7-I1…I3):** entitlement accrual (entitlement + append-only
  ledger + event), donation settlement (verify + receipt + auto-allocation) and
  case/beneficiary status transitions are atomic; `audit()` rides the transaction
  connection to avoid SQLite write-lock self-deadlock.
- **Cross-module link closed:** program-restricted donations flow office → verification →
  program auto-allocation → `EmpowermentProgram.collectedAmountToman` (mirror of the case
  funding mirror), with FK enforced on `DonationAllocation.program`.
- **Performance:** env-gated query logging, `@@index([status,expiresAt])` + throttled
  (60 s) payment-expiry sweep off the public poll path, batched checkout pricing (1 query
  replaces up-to-50), CalendarAttendee index; disbursement create surfaces allocation
  coverage; force-dynamic CMS public pages (publish is immediately visible).
- **Ops:** `GET /api/health[?deep=1]`, `scripts/backup_db.sh` (VACUUM INTO + integrity
  check + retention), DEPLOYMENT runbook v1.0 (backup/restore/migration/monitoring/
  production checklist/rollback), Persian route-level error boundaries for all three
  portals.
- **Verification:** 739 integration checks (7 suites incl. new stage7 with DB-level
  invariants) + 295 unit tests, all executed green; lint clean; production build green.
