# PROJECT MASTER SPECIFICATION — Noor Ehsan Fatemi Charity Management System

> **Status:** Authoritative. This document is the in-repository master specification distilled
> from the project owner's master prompt (received 2026-11-08). At the start of every stage,
> re-read this file together with `DEVELOPMENT_PROGRESS.md`, `DECISIONS.md`, `ROADMAP.md`, and
> the current codebase before planning any work. If this document conflicts with the owner's
> latest instruction, the owner wins — record the change in `DECISIONS.md`.

- **Foundation (Persian):** موسسه خیریه نور احسان فاطمی
- **Foundation (English):** Noor Ehsan Fatemi Charity Institute
- **Public website (live):** https://noor-ehsan-fatemi.space-z.ai (static mirror v1.2.0 served by this repo)
- **Legacy deployment (original SSR app):** https://noor-ehsan-fatemi-ksbe.zai-ai.site
- **System name:** Charity Management System (CMS) — پنل سازمانی + پرتال عمومی
- **Spec date:** 2026-11-08 · **Spec revision:** 1

---

## 1. Project Context

Design and implement a complete, production-grade administrative and operational management
platform for the foundation. This is NOT a simple admin dashboard: it is a comprehensive
Charity Management System covering the foundation's internal operations and external user
interactions.

The public website exists and is under development. Its visual identity, content structure,
business concepts, and features were inspected in Stage 0 (see `TECHNICAL_ASSESSMENT.md`) and
must be treated as the brand reference.

## 2. Core Business Domains

1. Charity and beneficiary management.
2. Financial assistance and support cases.
3. Individual donors and recurring donors.
4. Corporate sponsors and institutional supporters.
5. Fundraising campaigns.
6. Donation collection and allocation.
7. Social empowerment and employment programs.
8. Beneficiary-produced products.
9. E-commerce and order management.
10. Inventory and production management.
11. Financial accounting and transparency.
12. Organizational and employee management.
13. Public relations and communication.
14. Reports, analytics, and performance monitoring.

The platform must support both immediate financial assistance and long-term economic
empowerment.

## 3. Terminology and Brand Language (binding)

| Concept | Persian UI term | English/code term |
|---|---|---|
| Foundation | موسسه خیریه نور احسان فاطمی | Foundation |
| Beneficiary | همراه نور | `Beneficiary` |
| Beneficiary record | پرونده همراه نور | Beneficiary record |
| Donor | خیر | Donor |
| Corporate Sponsor | حامی سازمانی | Corporate Sponsor |
| Donation | کمک مالی | Donation |
| Support Case | پرونده حمایتی | Support Case |
| Empowerment Program | برنامه توانمندسازی | Empowerment Program |
| Product Creator | تولیدکننده | Producer |
| Admin Panel | پنل سازمانی | Internal Portal |

Rules: in database entities, code, API, and domain models use the standard technical term
(e.g. `Beneficiary`). In Persian UI use `همراه نور`, never `مددجو`. Avoid stigmatizing or
disrespectful language everywhere. Full glossary: `DOMAIN_GLOSSARY.md`.

## 4. Mandatory Authentication Architecture

Two distinct entry points:

**A. Public User Portal** — `/login`, `/register`, `/account`
For people outside the foundation: donors, customers, beneficiaries (همراهان نور), corporate
sponsors. The public login must NOT expose internal staff or administrator access.

**B. Internal Organization Portal** — `/office/login`, `/office/**`
Exclusively for authorized foundation personnel: Super Admin, CEO, Department Managers, Social
Workers, Financial Officers, Store Managers, Inventory Officers, Auditors, and other authorized
employees. Internal users must not be able to access the internal dashboard through the public
login interface.

Both portals may share identity infrastructure, but must have separate authentication flows,
authorization policies, interfaces, and session boundaries. Never rely on hiding navigation
links as a security mechanism: every protected page, API endpoint, and data operation must
independently enforce authorization.

## 5. Multi-Role Identity Model

A person may have multiple relationships with the foundation (donor + customer + beneficiary +
corporate representative). Never create duplicate accounts for multiple roles. Separate these
concepts:

1. Identity
2. Authentication credentials
3. User account
4. Organizational membership
5. Public-facing roles
6. Internal staff roles
7. Permissions
8. Relationships with business entities

Role assignment and permission management are independent from user identity. Support multiple
roles per user where appropriate.

## 6. Role-Based Access Control (RBAC)

Proper RBAC with: roles, permissions, role-permission mappings, user-role assignments,
organizational scope, resource-level authorization, permission inheritance only where
explicitly defined, separation of duties, access revocation, and audit trails.

Permissions must be granular. Canonical examples (the registry grows with the system):

```
beneficiary.view            beneficiary.create         beneficiary.update
beneficiary.archive         beneficiary.approve
case.view                   case.create                case.assign
case.approve
donation.view               donation.reconcile
finance.transaction.create  finance.transaction.approve
finance.report.view         finance.report.export
product.create              product.publish
order.manage                inventory.adjust
user.manage                 role.manage
system.settings.manage      audit.view
```

Never grant permissions merely because a user can see a menu item.

## 7. Technical Discovery Rules

Before writing code: inspect the existing repository; identify frontend/backend technologies;
identify database technology and ORM; inspect current authentication/authorization; identify
existing UI components and design system; inspect website structure and brand identity;
identify existing APIs and integrations; identify deployment architecture and environment
configuration.

Do not replace the existing technology stack without a documented technical justification
(recorded in `DECISIONS.md`). Do not recreate existing features unnecessarily. Preserve working
functionality. Do not assume an empty-looking page means the underlying functionality does not
exist.

## 8. Engineering Standards

- Clean Architecture or an equivalent maintainable architecture; separation of concerns;
  modular domain design; SOLID principles where applicable; DRY without excessive abstraction.
- Database migrations.
- Strong validation on both frontend and backend.
- Secure authentication and authorization.
- Structured error handling; centralized logging; API documentation; automated tests.
- Responsive UI; accessibility; localization readiness; Persian and RTL support.
- Maintainable and documented code.
- Code identifiers, comments, logs, API documentation, and technical error messages must be
  in **English**.
- User-facing interface language must be **Persian by default**.
- Use Gregorian dates internally and Jalali presentation in the Persian interface. Store
  timestamps consistently in UTC and convert them according to the configured timezone.
- Currency must be configurable. Support Iranian Toman and Rial correctly, without ambiguous
  conversions.

## 9. Security and Privacy

The system handles sensitive personal, family, financial, and social information. Security is
a first-class requirement. Implement: secure password hashing; secure session management;
session expiration and revocation; rate limiting; brute-force protection; CSRF protection where
applicable; XSS prevention; SQL injection prevention; secure file uploads (type + size
validation); private document storage; encryption in transit; encryption at rest for sensitive
data where feasible; least-privilege authorization; audit logging; sensitive-field access
restrictions; backup and recovery strategy.

Beneficiary documents, medical records, family information, and financial details must never
be exposed to unauthorized users. Never put sensitive information in public APIs, URLs, logs,
or analytics events.

## 10. Data Integrity

All financial and inventory operations must be transaction-safe. Implement: unique transaction
identifiers; idempotent payment processing; duplicate request protection; immutable financial
ledger entries; reconciliation workflows; reversal entries instead of destructive financial
edits; explicit approval workflows; inventory movement history; order status history; audit
history for important changes.

Never hard-delete financial records or approved support transactions.

## 11. UI/UX Requirements

The internal panel is a professional enterprise-grade RTL dashboard: Persian-first; RTL
layout; responsive desktop/tablet/mobile; professional sidebar navigation; context-aware top
navigation; breadcrumbs; search; notifications; user profile and session controls; dashboard
widgets; data tables with pagination, sorting, filtering; advanced search; permission-based
export; validated forms; confirmation for destructive/sensitive actions; loading, empty,
error, and success states.

The public website's brand identity is the visual reference. The internal dashboard has its
own professional identity while remaining visually consistent with the public website. No
generic, unfinished, or placeholder-looking interfaces.

## 12. Mandatory Development Workflow

At the start of each stage: (1) read the master specification; (2) read all project
documentation; (3) read the previous stage's completion report; (4) inspect the current
codebase; (5) identify dependencies and constraints; (6) prepare an implementation plan.

During implementation: real backend functionality; real database persistence; frontend
integration; validation and authorization; automated tests; updated technical documentation.
Never use fake data as a replacement for real functionality.

At the end of each stage: run tests; run static analysis/linting; verify migrations; verify
access control; fix all critical issues; update documentation; produce a completion report (in
`DEVELOPMENT_PROGRESS.md`); list incomplete work explicitly; identify the exact next stage.

## 13. Cross-Stage Consistency Contract

All prompts are parts of ONE continuous project. Never interpret a stage as a separate
application. Never reset the project, redesign the database from scratch, replace the
architecture, or rename established domain entities unless a documented issue requires it.

Living project documents (update whenever implementation decisions change):

| Document | Purpose |
|---|---|
| `docs/PROJECT_MASTER_SPEC.md` | this file |
| `docs/ARCHITECTURE.md` | system architecture (umbrella) |
| `docs/BOUNDED_CONTEXTS.md` | 20 bounded contexts + context map |
| `docs/WEBSITE_ANALYSIS.md` | public website product analysis (brand reference) |
| `docs/DATA_MODEL.md` | logical data model + ER diagrams |
| `docs/RBAC_MATRIX.md` | role-permission matrix |
| `docs/API_SPECIFICATION.md` | API standards + endpoint map |
| `docs/NAVIGATION_AND_ROUTING.md` | routes, guards, sidebar IA |
| `docs/UI_UX_ARCHITECTURE.md` | admin design system & layout |
| `docs/SECURITY_ARCHITECTURE.md` | security mechanisms |
| `docs/DOMAIN_GLOSSARY.md` | terminology |
| `docs/DEVELOPMENT_PROGRESS.md` | stage reports + current state |
| `docs/DECISIONS.md` | ADR log |
| `docs/DEPLOYMENT.md` | deployment topology and runbooks |
| `docs/RISK_REGISTER.md` | risks & mitigations |
| `docs/OPEN_DECISIONS.md` | unresolved owner decisions |

These documents must be sufficient to restore the full project context in a new conversation
or with a new model.

## 14. Execution Protocol

Work proceeds in sequential stages defined in `ROADMAP.md`. The owner sends a stage prompt;
the team (assistant) executes that stage only, then stops and reports. Stages 0–7 (assessment
+ design baseline, platform/identity, people/cases, fundraising, empowerment/commerce,
finance/accounting, organization/HR/CMS/communication/monitoring, integration/security-audit/
QA/production-readiness) are complete — see `DEVELOPMENT_PROGRESS.md`. Stage 7 verified the
whole system independently (739 integration checks + 295 unit tests, all executed green),
hardened security (SECURITY.md findings ledger), made the money paths transactional, and
produced the operational runbook (DEPLOYMENT.md v1.0, 12-item production checklist).
Questions answerable by inspecting the repository or website must not be asked. If a genuinely
blocking technical decision exists, explain the alternatives and ask only the necessary
question.
