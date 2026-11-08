# DEVELOPMENT PROGRESS — Noor Ehsan Fatemi Charity Management System

> Living document. Each stage appends its completion report here (owner reads this first when
> a new session starts). Newest first.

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
