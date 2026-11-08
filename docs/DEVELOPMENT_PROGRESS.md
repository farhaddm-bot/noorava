# DEVELOPMENT PROGRESS — Noor Ehsan Fatemi Charity Management System

> Living document. Each stage appends its completion report here (owner reads this first when
> a new session starts). Newest first.

---

## Stage 2 — People, Beneficiaries and Support Case Management ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's STAGE 2 prompt (ROADMAP S3 scope)

### What was shipped

1. **Unified people registry (§1–2):** `Person` extended (contact, address, birth date,
   preferred channel, verification status, registration source); relationship types via
   `PersonRelation` (donor/customer/beneficiary/employee/volunteer/corporate_representative/
   other); tags, consent records, interaction history, documents, portal update-requests.
   **Duplicate detection** with configurable weighted rules in `SystemSetting`
   (nationalId/phone/email exact + fuzzy Persian-normalized full name; threshold 0.75) —
   live scanning on the create form, 409-with-candidates guard on create, authorized
   **merge** (transactional reference move + soft-delete + `PersonMergeLog` + audit).
2. **Households (§4):** `Household` + `HouseholdMember → Person` (D-015), directed
   person-to-person ties, duplicate-membership and one-active-household guards, historical
   memberships via `endedAt`.
3. **Beneficiaries همراه نور (§3, §5):** registration reusing registry persons (no
   duplicates), full socio-economic profile with **P3 field-level gating**
   (`beneficiary.sensitive.view` + `beneficiary.sensitive.viewed` audit), 8 configurable
   statuses with permission-checked transitions and append-only history; masked auditor
   views; optimistic locking.
4. **Support cases (§6–8):** categories from `LookupValue` (9 seeded, admin-configurable),
   case numbers `CASE-1405-####`, priority, amount set (requested/estimated/approved/
   collected/paid/remaining computed from disbursed assistance), 14-state **configurable
   workflow** (register → review → social assessment → document verification → financial
   evaluation → approval → funding → delivery → follow-up → closure; reject/return/
   suspend/reopen) with per-transition permissions and full history; **SoD approvals**
   (creator≠approver, proposer≠approver) with CEO L2 above the configurable threshold;
   assignments with primary-worker + notifications; assessments (social/document/
   financial); follow-up tasks with overdue alerts; visit/contact records; urgent-case
   escalation to managers; merged case timeline.
5. **Documents (§9):** private storage outside `public/` (`storage/private/`), UUID keys,
   magic-byte MIME sniffing + extension allowlist + 10 MB cap, authorized attachment
   streaming with per-read audit; no public file URLs exist.
6. **Self-service portal (§10):** `/account/beneficiary` — own masked profile, case
   statuses + timelines + entitlements, document submission (review queue + worker
   notification), profile update requests reviewed by the office; beneficiaries can never
   reach office APIs (portal isolation) or approve their own cases.
7. **Reports (§11):** `/office/reports` + API — beneficiary counts by status, household
   stats, cases by category/status, average processing time, overdue follow-ups, social
   worker workload, support distribution; aggregates only (anonymized).
8. **Dashboards/nav updated:** social-work widgets now live (active cases, in-review,
   overdue tasks), module status cards flipped to live, sidebar groups activated.

### Verification

| Item | Result |
|---|---|
| Unit tests | **35/35** (17 new: duplicate scoring, workflow maps, lifecycle permissions, P3 masking, lookups) |
| Integration | **92/92** `scripts/stage2_verify.mjs` — duplicates+merge, household guards, full case lifecycle incl. reject/return/suspend/reopen paths, SoD + CEO L2 threshold, sensitive masking (auditor masked, manager unmasked, **leak found & fixed**), document security (type sniffing, denied roles, no public URL), self-service restrictions, assignment boundaries (worker2 → 404), reports permission, audit coverage (merge/approvals/denials/sensitive views) |
| Stage 1 regression | **51/51** still green |
| Lint | 0 errors / 0 warnings |
| Browser | beneficiaries list + case detail (workflow/timeline/approvals) + self-service portal verified visually; client crash in DocumentsPanel (missing `useRef`) found via browser and fixed |
| Mirror probe | PASS (site untouched) |

### Notable fixes found by verification

- P3 leak: `getBeneficiary` returned `person.nationalId` unmasked on the detail path — fixed
  and regression-covered.
- Duplicate guard ordering: soft candidates now precede hard uniqueness conflicts.
- MIME sniffing accepted <12-byte buffers blindly — tightened.
- Reports service had an invalid Prisma include (500) — fixed.

### Known limitations (explicit)

- Case `collectedAmountToman` is donation-driven and stays 0 until Stage 4 links donations;
  ledger postings for assistance arrive with the immutable ledger (Stage 4).
- Document preview is attachment-download only (inline viewer + AV hook at hardening stage).
- Household member relation edits reuse the same table (no separate history rows beyond
  endedAt) — full membership history is preserved by keeping ended rows.

### Next stage

Awaiting the owner's STAGE 3 prompt (per ROADMAP: donors, donations & the immutable ledger).

---

## Stage 1 — Core Platform, Authentication, RBAC and Admin Shell ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's STAGE 1 prompt (ROADMAP S1+S2 merged, D-011)

### What was shipped

1. **Foundation (ROADMAP S1):** D-003 landmine fixed — `/_next/static` wildcard replaced by
   an explicit frozen 14-file mirror asset list (`next.config.ts`); regression probe
   (`scripts/check_mirror_assets.mjs`) proves both the mirror and the app's own chunks
   resolve. Root layout: `lang=fa dir=rtl`, local Vazirmatn (4 weights), brand tokens
   (teal `#0f766e` / amber `#92400e`), security headers (CSP, nosniff, DENY,
   Permissions-Policy). Infra libs: config, structured logger with PII scrubbers, typed
   error hierarchy + API envelope, Jalali calendar (tested against Nowruz anchors),
   integer-Toman money, request correlation. ESLint scope fixed (bundled artifacts ignored).
2. **Identity model (SPEC §4–5):** `Person`, `User`, `Credential`, `Session`, `Role`,
   `Permission`, `RolePermission`, `UserRole` (scope + validity window),
   `StaffMembership`, `Department`, `StaffInvitation`, `VerificationToken`, `LoginHistory`,
   `AuditLog`, `Notification` — migration `m001_identity_rbac_core` + idempotent seed
   (107 permissions, 17+5 roles per D-012, 8 departments, bootstrap SUPER_ADMIN, demo team).
3. **Dual-portal authentication:** `/login` + `/register` (+ password reset, email
   verification, MFA enrollment) for the public portal; `/office/login` gated by an active
   `StaffMembership`; portal-scoped cookies with independent lifetimes; lockout
   (5 fails → 15 min, exponential); per-IP + per-identity rate limits; double-submit CSRF on
   every non-GET; optional TOTP MFA (RFC 6238, RFC-vector-tested); login history +
   device/session visibility + self-revocation; secure one-time invitation flow for staff.
4. **RBAC engine:** deny-by-default `requirePermission()` for every API route and page;
   role resolution is portal-scoped (public permissions can never satisfy office checks and
   vice versa); scopes (`global/department/assigned/own`) modeled on `UserRole`; effective
   permissions inspectable per user; SoD hooks per `RBAC_MATRIX.md` §6; last-active-
   SUPER_ADMIN protected from deactivation/suspension/role revocation.
5. **Admin shell:** RTL sidebar (264 px) with the owner's 14 navigation groups
   (permission-filtered; future modules shown disabled with stage chips), topbar with
   breadcrumbs, ⌘K global search (permission-scoped), notification center (unread count +
   mark-all-read), user menu, mobile off-canvas drawer, office 403/404 pages.
6. **Role-aware dashboards (real data only):** per-role widget sets (SADMIN/CEO/Finance/
   SocialWork/Store/Auditor) built from live aggregates — users by status, active sessions,
   lockouts 24 h, audit events, pending invitations, welfare staff — with module-status
   cards for domains that ship in Stages 3–10 (honest "pending", never fake numbers).
7. **User administration:** create staff users, invite (link shown once), activate/
   suspend/deactivate, assign/revoke roles with scope, department assignment, permission
   inspection, sessions + login history per user, office-role revocation kills office
   sessions immediately.
8. **Audit logging:** append-only `AuditLog` — actor, action, entity, before/after
   (scrubbed), requestId, IP, UA, success/failure; auth events + user-admin mutations +
   **every permission denial** (`access.denied`, D-014); audit viewer with filters; nobody
   can edit/delete rows (no code path exists).
9. **API v1:** 27 endpoints under `/api/v1` per `API_SPECIFICATION.md` §6.1 — envelopes,
   validation (zod strict, Persian-digit normalization), pagination/sort/filter on lists.

### Verification

| Item | Result |
|---|---|
| Unit tests (`bun test`) | **18/18 pass** — argon2, TOTP RFC vectors, lockout math, scrubbers, Jalali, money, RBAC helpers |
| Integration (`scripts/stage1_verify.mjs`) | **51/51 pass** — portal isolation, unauthorized routes/APIs, CSRF, permission boundaries + denial audit, multi-role identities, role changes, lockout, deactivation, session revocation/expiry, password-change revocation, registration/verification/reset, audit records, MFA challenge |
| Lint | `eslint .` — **0 errors, 0 warnings** |
| Migrations | `prisma migrate dev` on a fresh DB; seeds idempotent (re-run safe) |
| Browser (Agent Browser) | office login → dashboard → users → mobile drawer; public login → account → security; RTL/Persian rendering confirmed; no console/runtime errors in `dev.log` after fixes |
| Live-site regression | `GET /` mirror 200 (assets frozen); production site probe 200 |
| D-003 probe | `check_mirror_assets.mjs`: all frozen assets + own chunks PASS |

### Deliverables

Code (routes, modules, libs, UI), migration + seed, `docs/` updates (DATA_MODEL §9,
RBAC_MATRIX §2, API_SPECIFICATION §6.1, NAVIGATION_AND_ROUTING, SECURITY_ARCHITECTURE,
DECISIONS D-011…D-014, this report), synced to `download/noor-ehsan-fatemi-platform/`.

### Known limitations (explicit, non-blocking)

- Rate limiter and lockout counters are per-process memory (single-node by design; shared
  store = Stage 11 scale-out path, R-09). Integration probes rate-limit themselves and
  retry on 429.
- Email/SMS transports are console-mode until a provider is chosen (OD-04/OD-05) —
  verification/invite tokens surface to trusted surfaces (admin/returns) in that mode.
- Demo staff accounts (6 + donor) are seeded for verification and documented; removable
  via the user admin before go-live.
- Role-permission *editing* UI (`role.manage`) reads today; inline editing deferred to the
  settings stage — roles are DB data and editable via seed migrations meanwhile.

### Next stage

**Stage 2 per owner's prompts** — beneficiaries (همراهان نور) & support cases per ROADMAP S3
(or whatever the owner's STAGE 2 prompt defines). Stage 1 implementation is frozen until then.

---

## Stage 0 (revised) — Full Design Baseline ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's formal STAGE 0 prompt (discovery & architecture
design; implementation still forbidden) · **Decision:** D-010

### What was done

1. **Re-verified the Stage 0 inspection facts** (live site v1.2.0 build r2, legacy
   deployment alive, rewrites/schema/deps unchanged) — addendum in
   `TECHNICAL_ASSESSMENT.md` §11; website product analysis added in `WEBSITE_ANALYSIS.md`
   (grounded in a fresh HTML extraction: navigation, sections, categories, tiers, FAQ,
   form fields, constants — `scripts/stage0_website_extract.py`).
2. **Authored the full design baseline** (new documents):
   - `BOUNDED_CONTEXTS.md` — 20 bounded contexts (responsibilities, entities, dependencies,
     boundaries) + Mermaid context map + binding dependency rules.
   - `DATA_MODEL.md` — normalized logical model (~70 entities, catalog per context),
     soft-deletion classes, financial-integrity rules, P0–P3 sensitive-data classification,
     index strategy, migration ordering, **8 Mermaid ER diagrams**.
   - `RBAC_MATRIX.md` — 10 internal + 5 public roles; complete permission registry with
     per-family matrices; scope semantics; separation-of-duties pairs; admin rules.
   - `API_SPECIFICATION.md` — conventions, versioning, authN/authZ, envelopes & error
     codes, validation, pagination/filtering/sorting, idempotency contract, endpoint map
     with stages, examples.
   - `NAVIGATION_AND_ROUTING.md` — every public & office route, guards, sidebar IA,
     breadcrumbs, responsive behavior, URL conventions.
   - `UI_UX_ARCHITECTURE.md` — design tokens (from the site's brand), admin layout,
     dashboard architecture, RTL rules, shared component system, forms/tables standards,
     notifications/search/four-states.
   - `SECURITY_ARCHITECTURE.md` — threat model, AuthN/AuthZ, injection defense, data
     protection per class, file security, headers, logging/audit, payments, backups, SDL.
   - `RISK_REGISTER.md` — 20 risks scored with mitigations & owning stages.
   - `OPEN_DECISIONS.md` — 15 unresolved owner decisions with recommendations & needed-by
     stage (none blocking Stage 1).
3. **Updated existing docs:** ROADMAP (§3 schedule, §5 status, Stage 2 wording),
   PROJECT_MASTER_SPEC (§13 doc table +10), TECHNICAL_ASSESSMENT (addendum),
   DECISIONS (D-010), ARCHITECTURE (v0.2 pointers), DOMAIN_GLOSSARY (new terms).
4. **No application code written** (per the stage instruction).

### Stage exit checklist (SPEC §12)

| Item | Result |
|---|---|
| Tests / lint | N/A — documentation only (no code touched) |
| Migrations | none added; existing template state re-verified |
| Access control | N/A — none exists yet (Stage 2) |
| Critical issues | none introduced; R-01 landmine remains scheduled as Stage 1 first task |
| Documentation | complete for Stage 0 revised (18 living docs) |
| Live-site regression | probed 2026-11-09 — v1.2.0 healthy at https://noor-ehsan-fatemi.space-z.ai |

### Deliverables

All documents under `docs/` (repository = source of truth), synced to
`download/noor-ehsan-fatemi-platform/docs/` + refreshed `…-docs-stage0.zip`.

### Incomplete / deferred (explicit)

- Nothing required by the STAGE 0 prompt is missing. Deferred **by design**: physical
  Prisma schema, permission seeds, OpenAPI generation, real endpoints — they begin in
  Stage 2 per `ROADMAP.md` (Stage 1 = foundation & brand system, no domain endpoints).

### Next stage

**Stage 1 — Platform Foundation & Brand System** (ROADMAP §2): asset-collision fix
(D-003), Persian/RTL layout with local Vazirmatn (D-006), brand tokens, Jalali/money/
config/log libraries, app shells, testing baseline, ARCHITECTURE/DEPLOYMENT finalized.

---

## Stage 0 — Technical Assessment & Roadmap ✅ COMPLETE

**Date:** 2026-11-08 · **Per:** PROJECT_MASTER_SPEC §14 (inspect, assess, roadmap — no app code)

### What was done

1. **Inspected the existing project** (full log in `TECHNICAL_ASSESSMENT.md` §2):
   - Live deployments probed with raw-HTML verification: **space-z.ai serves website v1.2.0**
     (this repo, via rewrites); the legacy SSR app (ksbe.zai-ai.site) is alive but its source
     is lost — only its mirrored output survives in `public/site`.
   - Repository, database, runtime, services, git state, and the v1.2.0 feature layers
     verified file-by-file (probe script: `scripts/stage0_probe.py`).
2. **Produced the Stage 0 document set** (this directory) — spec distillation, glossary,
   assessment, roadmap (11 stages), architecture draft, decisions log (D-001…D-009),
   deployment draft, and this report.
3. **No application code was written** (per the owner's execution instruction). One read-only
   probe script was added under `scripts/`.

### Key findings (details in TECHNICAL_ASSESSMENT)

- Repo = platform scaffold (src untouched) + `public/site` mirror served by `next.config.ts`
  rewrites; DB empty template models; no auth/RBAC/API of any kind — all interactivity on the
  public website is client-side simulation (mock gateway, localStorage forms).
- **Critical landmine found:** the `/_next/static` wildcard rewrite shadows the app's own
  build assets → first real app route would break; fix scheduled as Stage 1's first task
  (D-003).
- Stack gap is small — scaffold already ships the required primitives (shadcn/ui, RHF+zod,
  TanStack, recharts, next-intl); work is domain engineering + Persian/RTL productization.

### Stage exit checklist (SPEC §12)

| Item | Result |
|---|---|
| Tests | N/A — no code (assessment only) |
| Static analysis | N/A — no code changed |
| Migrations | none exist yet; verified template-only (Stage 1 starts the migration chain, D-009) |
| Access control | N/A — no guarded routes exist yet (Stage 2 introduces them) |
| Critical issues | none introduced; one pre-existing landmine documented (§8.1) with fix scheduled |
| Documentation | complete for Stage 0 (see below) |
| Live-site regression | probed — v1.2.0 healthy at https://noor-ehsan-fatemi.space-z.ai |

### Deliverables

`PROJECT_MASTER_SPEC.md`, `DOMAIN_GLOSSARY.md`, `TECHNICAL_ASSESSMENT.md`, `ROADMAP.md`,
`ARCHITECTURE.md` (draft v0.1), `DECISIONS.md` (D-001…D-009), `DEPLOYMENT.md` (draft v0.1),
this file. Synced to `download/noor-ehsan-fatemi-platform/docs/` for the owner.

### Incomplete / deferred (explicit)

- `DATA_MODEL.md`, `RBAC_MATRIX.md`, `API_SPECIFICATION.md` — intentionally NOT authored yet;
  they are created in their owning stages (ROADMAP §3) so they document real schemas rather
  than speculation.
- No implementation started — awaiting the owner's stage prompt (binding protocol).

### Next stage

**Stage 1 — Platform Foundation & Brand System** (ROADMAP §2): asset-collision fix (D-003),
Persian/RTL root layout with local Vazirmatn (D-006), brand tokens, Jalali/money/config/log
libraries, app shells, testing baseline, ARCHITECTURE/DEPLOYMENT finalized.

---

## Doc Sync Rule (every stage)

After each stage: update `docs/*`, then copy the whole tree to
`download/noor-ehsan-fatemi-platform/docs/` so the owner can read it. The repository copy is
the source of truth.
