# IMPLEMENTATION ROADMAP — Noor Ehsan Fatemi Charity Management System

> Stage 0 (assessment + design baseline) and Stage 1 (owner's combined S1+S2: core platform,
> authentication, RBAC, admin shell) are complete — see `DEVELOPMENT_PROGRESS.md`. Stages
> below are executed strictly one at a time, each triggered by the owner's stage prompt,
> each ending with a completion report in `DEVELOPMENT_PROGRESS.md`. Scope changes require
> a `DECISIONS.md` entry (D-011 merged the original S1+S2 into the owner's STAGE 1).

## 0. Stage Protocols (binding for every stage)

**Startup checklist (before any code):**

1. Re-read `PROJECT_MASTER_SPEC.md`, `DEVELOPMENT_PROGRESS.md` (previous report),
   `DECISIONS.md`, `ROADMAP.md` (this stage's entry), relevant domain docs.
2. Inspect current codebase and DB state; confirm the live site is healthy.
3. Write a short implementation plan; list risks.

**Exit checklist (before reporting done):**

1. Tests relevant to the stage pass; `lint` clean (or deviations listed).
2. Prisma migrations verified (up + fresh db); no `db push` in the stage path.
3. Access control verified — negative tests for every guarded route/API.
4. The live public website still works at `/` (regression probe).
5. Docs updated (`DATA_MODEL.md`, `RBAC_MATRIX.md`, `API_SPECIFICATION.md`, this file's
   progress notes) + completion report appended to `DEVELOPMENT_PROGRESS.md`, including
   **incomplete work** and the **exact next stage**.
6. Docs synced to `download/noor-ehsan-fatemi-platform/docs/` for the owner.

## 1. Stage Dependency Map

```
S0 assessment ✅
└─ S1 foundation ──────────┬──────────────────────────────┐
   └─ S2 identity/auth/RBAC ┤                             │
      └─ S3 beneficiaries ─ ┼─ cases ─┐                   │
      └─ S4 donors+ledger ──┼────────┼─ finance            │
      └─ S5 programs+inventory ──────┤                    │
         └─ S6 orders+payments ──────┤                    │
            └─ S7 public portal + site absorption ────────┤
      └─ S8 org/HR (after S2) ────────┤                   │
      └─ S9 communication (after S2) ─┤                   │
         └─ S10 reports/analytics (needs S3–S6 data) ─────┤
            └─ S11 hardening, backup, go-live ◄───────────┘
```

S8/S9 can be interleaved after S2 by owner preference; S10 requires S3–S6; S11 closes.

## 2. Stage Catalog

### Stage 1 — Platform Foundation & Brand System

**Goal:** make the scaffold a Persian/RTL, brand-aligned, logged, tested application shell
without touching the live site.

- Fix the dual-build asset collision (D-003): replace the `/_next/static/*` wildcard rewrite
  with an explicit frozen list of the mirror's assets (9 chunks + 1 css + 4 fonts); add a
  regression script asserting both `/<app-route>` and `/` (mirror) resolve.
- Root layout: `lang="fa" dir="rtl"`, local Vazirmatn (from `public/site/_next/static/media`
  into `src/assets/fonts` + `next/font/local`), Persian metadata, remove Geist/Google fonts.
- Design system: extract brand tokens from the public site (teal `#0f766e`, amber `#92400e`,
  radius, shadows) into `globals.css` theme variables; office-panel visual identity derived
  from the same tokens (professional, denser, enterprise).
- Infrastructure libs: centralized structured logger (English), typed error hierarchy +
  API error envelope, Jalali date utils (convert + format + fa digits), money utils
  (integer Toman, Rial display), config module (timezone, currency).
- App shells: public shell (`/login`, `/register`, `/account` placeholders with the brand
  header/footer) and office shell (`/office` with sidebar, topbar, breadcrumbs, RTL) —
  navigation structure prepared, pages gated placeholders.
- Testing/linting baseline: vitest or bun test runner wired, eslint on the new paths, CI
  script; conventional commits from now on.
- Docs: finalize `ARCHITECTURE.md` v1, `DEPLOYMENT.md` v1 (current topology), DECISIONS
  D-003 implemented.

**Exit:** live site unchanged (probe), a sample office page and portal page render in
Persian/RTL with the app's own assets (collision fixed), lint+tests green.

### Stage 2 — Identity, Dual-Portal Authentication & RBAC

**Goal:** the security backbone per SPEC §4–§6.

- Prisma: `User`, `Credential`, `Session` (portal-scoped), `Role`, `Permission`,
  `RolePermission`, `UserRole` (with optional org scope), `StaffMembership`, `AuditLog`;
  migrations; seed: role templates (Super Admin, CEO, Department Manager, Social Worker,
  Financial Officer, Store Manager, Inventory Officer, Auditor) + permission registry
  (SPEC §6 list + new ones this stage needs).
- AuthN: password hashing (argon2/bcrypt), public `/login` + `/register` (donor/customer/
  beneficiary accounts), internal `/office/login` requiring an active `StaffMembership`;
  separate session cookies per portal with independent expiry/revocation; brute-force lockout
  + rate limiting on auth endpoints; CSRF strategy for state-changing requests.
- AuthZ: permission middleware for every API route + server components; helper
  `requirePermission()`; separation of duties (creator ≠ approver) hooks.
- Audit: auth events (login, failure, logout, revocation) + first guarded-operation logs.
- UI: Persian auth forms (public portal styled like the website; office login minimal,
  professional), `/account` profile stub, `/office` dashboard with session controls.
- Auth method decision finalized with evidence (custom DB sessions vs next-auth v4) —
  D-005 resolved; `RBAC_MATRIX.md` seeded & verified against the registry (initial matrix
  exists since Stage 0 revised, D-010); `API_SPECIFICATION.md` extended with auth
  endpoints; `DATA_MODEL.md` M001–M002 sections completed with real schema.

**Exit:** negative tests prove public session cannot reach `/office`; unauthorized API calls
return 403 with audit entries; both portals demoable.

### Stage 3 — Beneficiaries (همراهان نور) & Support Cases

- Prisma: `Beneficiary` (person + family members), `BeneficiaryDocument` (private storage),
  `SupportCase` (intake → assessment → approval → active → closed), `CaseAssignment`,
  `CaseApproval`, `Assistance` (funds allocated to a case); full audit.
- Secure uploads: type/size validation, private storage outside `public/`, authorization on
  every document fetch; sensitive-field rules (Social Worker vs Auditor views).
- Office UI: data tables (TanStack) with pagination/sort/filter, advanced search, validated
  forms, confirmations, archive actions (soft), status timelines.
- `DATA_MODEL.md` + `API_SPECIFICATION.md` extended; Persian copy uses همراه نور.

**Exit:** full case lifecycle with approvals + assignment + audit; document access
enforcement proven by tests.

### Stage 4 — Donors, Donations & Immutable Financial Ledger

- Prisma: `Donor` (individual + corporate), `Donation` (one-off/recurring pledges; kinds:
  general, sadaqah, fitriyah, kaffarah, campaign-earmarked), `Campaign`, `LedgerEntry`
  (immutable, unique transaction IDs), `ReversalEntry`, `ReconciliationBatch`,
  `FinanceApproval` (create ≠ approve).
- Idempotency keys on payment recording; no destructive edits — corrections are reversals;
  allocation of donations to cases (`Assistance` from Stage 3).
- Office UI: donation recording, donor profiles (with giving history), reconciliation
  workflow, ledger viewer with export (permission `finance.report.export`).
- Recurring donation scheduling model (daily/weekly/monthly) — matches the public site's
  v1.2.0 صدقه periods.

**Exit:** ledger integrity tests (immutability, idempotent replay, reversal math); approval
separation of duties enforced.

### Stage 5 — Empowerment Programs, Producers & Inventory

- Prisma: `EmpowermentProgram`, `ProgramEnrollment`, `Producer` ( Beneficiary link),
  `Product`, `InventoryItem`, `InventoryMovement` (append-only history), production batches
  (workshops).
- `inventory.adjust` permission; stock operations transaction-safe; movement history
  immutable.
- Office UI: program management, producer profiles, product catalog editing (draft →
  publish with `product.publish`), inventory dashboard with movement log.

**Exit:** stock correctness under concurrent adjustments (tests); movement history complete.

### Stage 6 — E-commerce, Orders & Payment Abstraction

- Prisma: `Order`, `OrderItem`, `OrderStatusHistory` (append-only), `PaymentTransaction`
  (unique IDs, idempotent), shipment entities.
- Payment gateway **adapter interface** + mock adapter replicating today's test gateway
  («بانک آینده‌نگر») behavior for parity; real PSP pending owner credentials (ROADMAP §4).
- Server-side cart; checkout transaction-safe (stock reservation → payment → deduction);
  order lifecycle with history.
- Public storefront basics (catalog browse pages) served by the app — still shadowed by the
  mirror at `/` until Stage 7 (test under a temporary route prefix).

**Exit:** order+inventory atomicity tests; payment idempotency tests; mock gateway parity
with the public site's flow.

### Stage 7 — Public Portal Completion & Static-Site Absorption

- The five help methods become real APIs (`HelpRequest` + kinds per GLOSSARY §5): skill,
  in-kind, sadaqah, fitriyah/kaffarah, money box — replacing `localStorage` submissions with
  DB records + office work queues.
- `/account` self-service: my donations, my orders, my help requests, recurring donation
  management; corporate sponsor area.
- **Website absorption:** implement the public pages as real app routes (home, cases, shop,
  transparency, FAQ, about) driven by the database; parity checklist against the mirror
  (sections, brand, content); then remove the mirror rewrites and retire `public/site`
  (kept in git history; `download/` packages frozen at v1.2.0).
- v1.1.0/v1.2.0 UX patterns (show-more compaction, bottom sheets) re-implemented natively.

**Exit:** parity checklist signed off; site served entirely by the app at `/`; mirror
retired; no regression in Lighthouse basics.

### Stage 8 — Organization & HR Management

- Prisma: `Employee`, `Department`, `Position`, `EmploymentHistory`; ties into
  `StaffMembership` and RBAC org scope; org chart UI.
- Employee self-service inside `/office` (profile, basic HR actions per permissions).

**Exit:** org structure drives authorization scope where defined; audit covers HR changes.

### Stage 9 — Communication, Campaigns & PR

- Prisma: `Announcement`, `Notification` (in-app + read states), `ContactMessage`, public
  campaign pages (fundraising with progress).
- Office UI: announcement authoring (draft → publish), notification center, inbox for
  contact messages; public pages in Persian with brand identity.

**Exit:** notification delivery + read states work; campaign pages show real progress data.

### Stage 10 — Reports, Analytics & Transparency

- KPI dashboards per domain (beneficiaries, cases, donations, ledger, inventory, orders);
  report builder; exports (CSV/PDF) permission-gated.
- Public transparency page driven by real ledger data — replaces the mirror's hardcoded
  charts; monthly transparency report generation (PDF) with `finance.report.export`.

**Exit:** exports respect permissions (negative tests); public figures reconcile with the
ledger.

### Stage 11 — Hardening, Backup & Go-Live

- Security review: full RBAC matrix verification, upload security, rate limits, session
  policies, dependency audit; penetration-style self-check list.
- Test coverage gaps closed; load sanity on SQLite WAL; backup/recovery runbook + scheduled
  backups of `db/` and private documents; `DEPLOYMENT.md` final (go-live topology, custom
  domain decision, DNS, rollback).
- Remove/flag the mock payment adapter if real credentials arrive; otherwise document
  test-mode explicitly.

**Exit:** production-readiness report; owner sign-off; go-live.

## 3. Document Authoring Schedule

| Doc | Authored | Updated |
|---|---|---|
| `PROJECT_MASTER_SPEC.md`, `DOMAIN_GLOSSARY.md`, `DECISIONS.md`, `DEVELOPMENT_PROGRESS.md`, `ROADMAP.md`, `TECHNICAL_ASSESSMENT.md` | Stage 0 ✅ | continuously |
| `ARCHITECTURE.md`, `DEPLOYMENT.md` | Stage 0 (draft) | Stage 1 final, Stage 11 final |
| `WEBSITE_ANALYSIS.md`, `BOUNDED_CONTEXTS.md`, `NAVIGATION_AND_ROUTING.md`, `UI_UX_ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md` | Stage 0 revised ✅ (2026-11-09, D-010) | refined in their owning stages |
| `DATA_MODEL.md`, `RBAC_MATRIX.md`, `API_SPECIFICATION.md` | Stage 0 revised ✅ (full initial versions, D-010) | extended in Stages 2–9 |
| `RISK_REGISTER.md`, `OPEN_DECISIONS.md` | Stage 0 revised ✅ | reviewed at every stage exit |

## 4. Open Items Requiring Owner Input (non-blocking — flagged early)

1. **Real payment gateway (Stage 6):** which PSP (Sepan/IDPay/Zarinpal/etc.), merchant
   credentials, and callback domain. Until provided, the platform runs the mock adapter in
   documented test mode — no real money.
2. **Go-live domain (Stage 11):** keep the platform named deployment, or a custom
   foundation domain with DNS; affects absolute-path assumptions (root binding).
3. **SMS/OTP provider (optional, Stage 2+):** if phone-OTP login is wanted for the public
   portal, a provider and credentials are needed; email+password works without it.
4. **Data protection sign-off (Stage 3):** owner confirms the sensitive-data policy
   (retention, who may see medical/family fields) — engineering enforces whatever is agreed.
5. **Foundation branding assets (Stage 1):** higher-resolution logo files if available;
   otherwise the current `logo.svg` is used.

## 5. Current Status

- Stage 0 ✅ complete (assessment + roadmap + doc set).
- Stage 0 revised ✅ complete (2026-11-09): per the owner's formal STAGE 0 prompt, the full
  design baseline was authored — website analysis, 20 bounded contexts, initial database
  design with ER diagrams, complete RBAC matrix, API standards, navigation/routing spec,
  UI/UX architecture, security architecture, risk register, open decisions (D-010).
- Stage 1 ✅ (owner's combined S1+S2, D-011), Stage 2 ✅ (owner's STAGE 2 = roadmap S3),
  **Stage 3 ✅ (owner's STAGE 3 = donors, donations, campaigns & corporate sponsorship —
  roadmap S4 scope minus the immutable ledger, which moves to Stage 4 with the owner's
  next prompt)** — see `DEVELOPMENT_PROGRESS.md` for completion reports.
- **Stage 4 (owner's numbering — empowerment/production/commerce/inventory) shipped 2026-11-09;** the roadmap's original "Stage 4 ledger" scope landed as the append-only producer ledger (D-022).
- **Stage 5 (owner's numbering — finance, accounting & financial transparency) shipped 2026-11-09;** the general double-entry module the earlier reports deferred is now live (D-025…D-029): chart of accounts + periods, 7-kind transactions with configurable approvals and SoD, mirror reversals, support disbursements with an over-payment guard, manual-first bank reconciliation, public transparency via approved versioned snapshots behind a privacy scanner, a read-only auditor portal with findings, and all 11 financial reports. See `DEVELOPMENT_PROGRESS.md` (Stage 5 report) and `DATA_MODEL.md` §13. Stage 5 code is frozen until STAGE 6.
- **Stage 6 (owner's numbering — organization, HR, tasks/workflow, calendar, CMS, communication, notifications, system configuration, monitoring, admin dashboard) shipped 2026-11-09 (D-030…D-034):** multi-location org structure without multi-tenancy, HR records with P3 salary masking and append-only history, the reusable task system with escalation + reminders, the organizational calendar with recurrence and Jalali presentation, the public-site CMS with the 6-step publish workflow and SoD, the communication center over provider abstractions with scheduled sends, the centralized notification center with preference matrices, the protected settings module with write-only secrets, the monitoring console (security/integrations/jobs/backups) and the permission-filtered configurable admin dashboard. See `DEVELOPMENT_PROGRESS.md` (Stage 6 report) and `DATA_MODEL.md` §14. Stage 6 code is frozen until STAGE 7.
