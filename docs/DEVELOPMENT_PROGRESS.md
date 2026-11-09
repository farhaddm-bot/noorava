# DEVELOPMENT PROGRESS — Noor Ehsan Fatemi Charity Management System

> Living document. Each stage appends its completion report here (owner reads this first when
> a new session starts). Newest first.

---

## Stage 7 — System Integration, Security Audit, QA & Production Readiness ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's STAGE 7 prompt (integration review, security audit,
data integrity, performance, UI/UX, automated testing, operational readiness, final docs,
final report). Explicit ground rule honored: **no previous stage was trusted — everything
was re-verified against the actual repository and a live server.** Three deep audit agents
(security, cross-module workflows, performance) + a UI/UX agent swept the codebase; all
findings were then dispositioned by code.

### Verification-first results (pre-fix)

| Verification | Result |
|---|---|
| Unit tests re-run | 268/268 pass (Stage 1–6 suites) |
| Integration suites re-run | stage1 51 · stage2 92 · stage3 88+27F ← **real regressions found** (see fixes) · stage5 125+2F · stage6 146 |
| Two deep audits | Security: 2 HIGH + 2 MED + 6 LOW findings; Workflow: 4 broken/missing links + 2 non-transactional money paths; Performance: 8 prioritized fixes |
| UI/UX audit | 2 HIGH + ~20 M/L findings (no mock data found; no TODO/lorem anywhere) |

### What was shipped (9 sections of the prompt)

1. **Integration review (§1):** every cross-module chain traced by code-path AND executed:
   identity (portal separation, multi-role, immediate role changes, revocations, cross-portal
   rejection), beneficiary chain (registration→assessment→case→approval→allocation→
   disbursement→follow-up→closure) now exercised in ONE continuous flow, donation chain
   (intent→verify→allocation→receipt→posting→transparency), commerce chain
   (checkout→payment→entitlement→ledger→payout), finance chain (approval→posting→
   reconciliation→reports→transparency). Four broken links found and fixed (below).
2. **Security audit (§2):** 15 areas reviewed; 12-item findings ledger recorded in the new
   `SECURITY.md §5`. **Fixed:** S7-01 prod token exposure (HIGH), S7-02 live DB + .env in
   git (HIGH), S7-03 checkout CSRF (MED), S7-04 CSP unsafe-eval (MED), S7-05 task-attachment
   IDOR, S7-06 TOTP constant-time, S7-07 Argon2 re-hash on drift, S7-08 HSTS. **Accepted with
   rationale (documented):** in-memory rate-limit store (single-process scope, R-09),
   sandbox payment UI (OD-01 gate), beneficiary self-enrollment, ignoreBuildErrors debt.
3. **Data integrity audit (§3):** two money paths were NOT transactional — fixed:
   producer entitlement accrual (entitlement + append-only ledger + event now atomic,
   S7-I1), donation settlement (verify + receipt + auto-allocation atomic, S7-I3), case and
   beneficiary status transitions atomic (S7-I2). New FK: `DonationAllocation.program`.
   `audit()` gained a transaction-client parameter (global-client writes inside a SQLite
   transaction block on the write lock and expire the 5 s interactive transaction — root
   cause of the 27 stage-3 regressions my first attempt introduced; fixed and understood).
4. **Performance (§4):** measurable fixes landed — `log:['query']` was UNCONDITIONAL on
   every PrismaClient (now `NEC_DB_QUERY_LOG=1` only); payment-expiry sweep ran on EVERY
   public status poll (now throttled 60 s + batched `updateMany` + index); checkout pricing
   fetched products per line (N+1 up to 50 → one batched query); new indexes
   `PaymentTransaction(status,expiresAt)`, `CalendarAttendee(userId)`; CMS public pages
   switched to force-dynamic (publish→visible immediately); disbursement create surfaces
   allocation coverage; admin widgets already parallel internally (left as-is, documented).
5. **UI/UX audit (§5):** global Persian `error.tsx`/`not-found.tsx` for all three portals
   (SSR failures previously showed Next's English crash screen); **loading.tsx removed after
   it broke server-side 307 guards** (streaming turns redirects into 200+client-jump —
   found by the stage-5 page-denial checks, reverted, root-caused); checkout money-path
   inputs labeled + autocomplete + aria-labeled quantity buttons; settings console load
   failure no longer spins forever; /account gained a mobile nav (was unreachable on phones)
   and role-filtered tiles; stale placeholder content removed (dead `src/app/page.tsx`
   scaffold, register dev-leak message, stale «ماژول در مرحله ۴» pending cards on LIVE
   finance features, dead «درخواست‌های کمک» nav item, sidebar stage-footer);
   dashboard `activeSessions: undefined` render bug found live in the browser and fixed;
   RTL back-arrows corrected; shop empty-catalog message rewritten. Remaining polish
   documented (native prompt()/alert() dialogs, ~100 label associations, raw-table overflow
   wrappers).
6. **Automated testing (§6):** NEW `tests/unit/stage7.test.ts` (27 tests: hardening pins +
   integrity pins + schema/ops pins) → total unit 295/295; NEW
   `scripts/stage7_verify.mjs` — **78 executed checks**: security regressions (CSRF
   missing/wrong token, IDOR 404 + legitimate download, headers, health probe isolation, dev
   token contract), the four cross-module chains above, CMS publish→immediate-render,
   role-change-immediate-effect (grant → allowed next request; revoke → denied/401), and
   **direct DB global invariants** (every entitlement ↔ exactly one matching earning ledger
   row; Σdebit=Σcredit for ALL posted transactions; no over-allocation; reserved ≤ onHand;
   posting-bridge idempotency). Every suite re-executed green after the fixes.
7. **Operational readiness (§7):** `GET /api/health[?deep=1]` (no internals, no-store);
   `scripts/backup_db.sh` (SQLite `VACUUM INTO` online backup + `integrity_check` + 14-copy
   retention + optional BackupLog posting) tested live (12.7 MB snapshot, integrity ok);
   `DEPLOYMENT.md` rewritten to v1.0: env matrix, backup/restore-rehearsal procedure
   (RPO 24 h / RTO ≈ 10 min), migration procedure, logging/monitoring wiring, security
   configuration baseline, 12-item production checklist, rollback procedure.
8. **Final documentation (§8):** new `SECURITY.md`, `TESTING.md`, `USER_GUIDE.md`;
   `DEPLOYMENT.md` v1.0; Stage-7 sections appended to `DATA_MODEL.md`,
   `API_SPECIFICATION.md`, `ARCHITECTURE.md`, `RBAC_MATRIX.md`; this report.
9. **Final report (§9):** delivered in the owner reply — modules, verified workflows, test
   results, security/performance findings, limitations, outstanding tasks, deployment
   requirements, and a **conditional** production-readiness assessment (go-live gated on the
   documented checklist items — no critical security or integrity issue remains open in
   code).

### Broken links & bugs found by the integration review (all fixed)

- **Program allocations were a dead placeholder** («arrive with Stage 5») although programs
  shipped in Stage 4 — implemented end-to-end: office-recorded `type:"program"` donations,
  auto-allocation on verification, `recomputeProgramCollected`, FK enforced, eligibility
  guards, and the Stage 3→4 chain now executed green.
- **Disbursement never warned about funding coverage** — create response now carries
  `allocationCoverage` and shortfalls are audited (policy: warn-not-block, documented).
- **Dashboard security card rendered `undefined`** for active sessions — field wired.
- **CMS publish could sit stale** on `/articles`, `/p/{slug}`, `/faq` (no revalidation,
  no dynamic rendering) — force-dynamic applied to all four public CMS pages.
- **Regressions introduced and caught by my own suites during this stage** (kept for the
  record): (a) transaction-client shadowing bug in the payment callback (donationId vs
  `tx`), fixed; (b) global-client audit writes inside the settlement transaction expired the
  5 s interactive transaction — 27 stage-3 failures, fixed via the audit client param;
  (c) `loading.tsx` boundaries turned server-side 307 page guards into streamed 200s —
  removed after the stage-5 denial checks flagged it. All three are now regression-pinned
  (stage3/5 suites + stage7).

### Verification (post-fix, all executed)

| Item | Result |
|---|---|
| Unit tests (`bun test`) | **295/295** (12 files; 27 new stage-7 pins) |
| Integration suites | **51 + 92 + 115 + 130 + 127 + 146 = 661** stage1–6, all green |
| New stage7 suite | **78/78** (HTTP chains + DB invariants) |
| Lint | 0 errors / 0 warnings (full project) |
| Build | `next build` ✓ compiled successfully, 203 routes (standalone) |
| Browser | shop + donate on 390 px mobile (RTL correct, back-arrow fix live, LTR-isolated codes), office admin dashboard on 1440 px (live KPIs, permission widgets, fixed session counter), office login (labeled inputs) |
| Backup drill | `scripts/backup_db.sh` → 12.7 MB snapshot, `integrity_check: ok` |
| Docs | SECURITY/TESTING/USER_GUIDE created; DEPLOYMENT v1.0; Stage-7 sections in DATA_MODEL / API_SPECIFICATION / ARCHITECTURE / RBAC_MATRIX |

### Known limitations (explicit, non-blocking)

- No Playwright/browser-automated E2E yet (HTTP suites + manual browser passes; backlog).
- Rate-limit store is in-memory — correct for the single-process deployment; revisit at
  horizontal scale (R-09). Direct `:3000` exposure must stay blocked behind the edge.
- Notification fan-out stacks are still triplicated (Stage 1 `notify` vs Stage 3/4 donor
  stacks vs Stage 6 center) — functionally complete with preference matrices, but a
  consolidation is a hardening-stage refactor (tracked).
- Producer payout bank-file export rides the producer-payout CSV until the PSP/bank
  decisions (OD-01 family); statement import remains CSV-only (OFX/XLSX stubs behind the
  seam).
- UI polish backlog: native `prompt()/alert()` dialogs in ~12 flows, ~100 form labels
  without `htmlFor`, `overflow-x-auto` wrappers for raw tables outside the shadcn `Table`,
  graphical org chart, dead-letter requeue view for the outbox.
- `typescript.ignoreBuildErrors: true` stays until the ~25 cosmetic type errors (mostly in
  `examples/`, `download/` copies, bun:test typing) are cleaned; runtime behavior is covered
  by the 739 executed integration checks.
- Production token gate (S7-01) is unit-pinned + code-reviewed; re-verify on a
  `NODE_ENV=production` staging deploy before go-live (checklist item in DEPLOYMENT §7).

### Next stage

**Stage 8 per the owner's next prompt.** Stage 7 code is frozen until then.

---

## Stage 6 — Organization, HR, Tasks, Calendar, CMS, Communication, Configuration & Monitoring ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's STAGE 6 prompt (11 modules). Builds on the Stage 1
identity/RBAC core (22 roles, audit log), Stage 2 people registry (no duplicate identities)
and Stage 3–5 domain data (real KPI sources for the admin dashboard). Decisions
**D-030…D-034** recorded.

### What was shipped

1. **Organization management (§1):** `OrgLocation` (branches/operational sites with a
   single-primary invariant), `Team` (inside a department + location + lead), `JobPosition`
   (level/family lookups), versioned `OrgPolicy` (new version retires the previous — history
   kept), org chart payload (department tree + teams + positions + reporting lines via
   `Employee.managerId`). **Single foundation, NO multi-tenancy** (D-030); adding a branch is
   data entry — departments/teams/events/employees all carry an optional locationId.
2. **Employee management (§2):** `Employee` HR master 1:1 over the office account + registry
   Person — kept SEPARATE from public profiles. Employment type/status lifecycle, contract
   kind/window, position/department/location/manager (manager ≠ self), optimistic locking.
   **Salary is P3:** stripped from list payloads, masked on detail without
   `employee.salary.view`, every unmasked read audited (`employee.salary.viewed`). Skills,
   trainings (capacity + duplicate guards, participation states), employee documents (private
   storage) and **append-only** employment history where salary values are NEVER persisted.
   Access roles surfaced read-only from `UserRole`.
3. **Task & workflow management (§3):** reusable `Task` (`TSK-1405-####`, distinct from
   production `PTK-`) with assignment, 4 priorities, due dates, validated status flow
   (done/cancelled terminal), comments (notify participants, not self), attachments (private
   storage), reminders (runner-delivered), business-entity links (SupportCase /
   FinancialTransaction / Order / Campaign / Program / Internal) and **escalation**:
   overdue open tasks gain a level (≤ configured max) and notify a department manager —
   JobRun-tracked. Actor rule: creator/assignee/escalation-target or `task.close` drive
   status AND priority (both enforced — a service gap found by verification).
4. **Calendar & scheduling (§4):** `CalendarEvent` with all mandated kinds (meetings,
   appointments, beneficiary visits, follow-ups, campaign/production schedules, reminders)
   + attendees with RSVP (own-response only) + recurrence (daily/weekly/monthly with an
   end anchor, ≤90 occurrences expanded at create, deterministic window math verified) —
   Jalali presentation across the console via lib/jalali.
5. **Content management (§5):** full CMS for the public site — pages, articles, news,
   success stories, FAQs, banners, media, testimonials, navigation menus, per-page SEO
   metadata — with the mandated **draft → in_review → approved → scheduled → published →
   archived** workflow, per-gate permissions and **publish SoD: the author/last editor can
   never approve or publish their own revision** (D-031); scheduling accepts an explicit
   publish time (immediate when null) and the CMS sweep publishes due pages
   (JobRun-tracked); editing a published page demotes it to draft (version+1). Public
   routes `/articles`, `/articles/[slug]`, `/p/[slug]`, `/faq` read ONLY published rows.
6. **Communication center (§6):** `MessageTemplate` (dotted codes, `{{placeholder}}`
   extraction/interpolation, versioned), internal `Announcement` (all/department/role
   audiences with fan-out), message history + delivery status over the extended
   `OutboundMessage` (scheduled/queued/sent/failed, attempts, provider response),
   per-user preference matrices, scheduled sends, and **provider abstractions**
   (`SmsTransport`/`EmailTransport`, console transport default; settings-selectable —
   real providers plug into the seam without touching business logic, D-033).
7. **Notification center (§7):** centralized `dispatchToUser(userId, eventKind, payload)`
   resolving the channel matrix (user prefs → event override → configurable defaults;
   **in-app never muted**), priorities, event-kind taxonomy, delivery linkage to
   OutboundMessage, read/unread surface for both portals. Wired into tasks (assignment,
   comments, completion, escalation, reminders), calendar invites and announcements.
8. **System configuration (§8):** protected settings module (`/office/settings`) driven by
   a code registry (11 groups covering foundation info, currency/timezone/Jalali,
   financial approvals, payment gateway, SMS/email providers, storage, security policies,
   approval thresholds, revenue share, campaign config, notification defaults). **Secrets
   are write-only**: masked on every read (D-032), changes audited as facts, non-editable
   registry entries rejected, unknown keys 404, version bump per change.
9. **Audit & monitoring (§9):** monitoring console (`/office/monitoring`, `system.health.view`):
   security window (failed logins, denials, failed ops, lockouts, active sessions) with a
   recent-events feed, integration health (gateway callbacks, SMS/email modes + last
   results, scheduled/failed outbox), system health (uptime, DB size, users/staff, task
   backlog, 24h audit volume), **background job runs** (`JobRun` for all seven runners with
   manual triggers behind `monitor.job.run`) and **backup status** (ops-recorded
   `BackupLog` + 30-day roll-up). The Stage 1 audit-log explorer remains the row-level tool.
10. **Administration dashboard (§10):** `/office/admin` with 12 widget definitions, each
    carrying its required permission — entitlement = deny-by-default subset; per-user
    selection stored and re-filtered on write AND read; KPI aggregates computed server-side
    from live tables only (users/staff, cases funding, donations, finance ledger + banks,
    orders, tasks, calendar, content, communication, audit window, org structure, store).
11. **Testing (§11):** unit suite `tests/unit/stage6.test.ts` (64 tests) + integration
    `scripts/stage6_verify.mjs` (**138 checks**) covering employee access boundaries
    (salary masking + audit), CMS publishing permissions (SoD denials, invalid
    transitions, scheduled sweep, public 404s), notification delivery (assignment,
    comments, announcements, preferences round-trip, read-state), configuration security
    (secret masking, plaintext-absence scan, non-editable rejection), task assignment +
    escalation + priority boundaries, calendar recurrence/RSVP, monitoring/backup
    permissions, dashboard entitlement — plus page-guard and mirror regressions.

### Verification

| Item | Result |
|---|---|
| Unit tests (`bun test`) | **227/227** (64 stage-6: task + CMS workflow maps, slugify, template rendering, placeholder extraction, widget entitlement, settings registry/secret mask, job/calendar/HR vocabularies, 11 validator schemas, TSK/EVT/TRN generator shapes) |
| Integration (`scripts/stage6_verify.mjs`) | **146/146** — org structure (location/team/position, policy v2 append+retire, chart, auditor read), employee boundaries (P3 salary masked/stripped + audited, duplicate-profile 409, skills/history/trainings guards), tasks (assignment notification, flow validation, comment notifications, priority SoD, escalation runner on overdue task, runner denial), calendar (beneficiary visit, weekly recurrence series, RSVP, view-only denial), CMS (draft invisible publicly, author publish SoD 400, reviewer self-approval 400, reviewer publish denial, CEO publish, scheduled→sweep→public, bundle, FAQ boundaries), communication (templates, announcements fan-out, scheduled-not-dispatched-early, message history, preferences, read-state), settings security (finance 403, secret masked on write AND read, plaintext never present, non-editable 400, policy-driven runner), monitoring (worker 403, auditor console, JobRun rows, backup record/view, salary-view/settings/denial audit probes), admin dashboard (worker 403, entitlement filtering, selection round-trip, KPI payloads), documents & media uploads (binary-safe multipart: P3 employee doc upload/stream audited, task attachment actor rule, public media served, denials), 10 office pages render + 3 unauthorized 307s, public pages 200/404, mirror intact |
| Stage 1–5 regression | **51/51 · 92/92 · 115/115 · 130/130 · 127/127** still green |
| Lint | 0 errors / 0 warnings (full project) |
| Build | `next build` ✓ compiled successfully (standalone output) |
| Browser | admin dashboard, settings, tasks console, public articles/faq verified visually (RTL, Persian, live KPIs, permission-filtered widgets) |

### Notable fixes found by verification

- **Duplicate code generator:** a `nextTaskNo` already existed for production tasks
  (`PTK-`); the workflow generator renamed `nextWorkflowTaskNo` (`TSK-`) — caught by the
  bundler at first verify run.
- **Task priority bypassed the actor rule:** `setPriority` initially lacked the
  creator/assignee/target guard — an uninvolved user could re-prioritize others' tasks;
  fixed and regression-covered.
- **CMS reviewer SoD was escapable:** approving required author ≠ reviewer, but a page
  with no recorded last editor let the author approve their own revision; condition
  tightened to author OR last editor.
- **Scheduled publishing had no clock:** the `scheduled` transition persisted no publish
  time, so the sweep never fired; the transition now accepts `scheduledPublishAt`
  (immediate default) — sweep verified end-to-end.
- **Monitoring crashed on SQLite BigInt:** `PRAGMA page_count/page_size` return BigInt —
  serialized to Number before JSON.
- **Verify-script determinism:** user-lookup hardened (retry + explicit assertions), the
  invalid-transition probe moved to a throwaway task (the main task must stay open for
  escalation), recurrence window extended past the boundary occurrence, and a cleanup
  section now archives all suite-created content so the public site stays clean.

### Known limitations (explicit, non-blocking)

- Media/employee-document/task-attachment uploads are endpoint-complete (magic-byte
  sniffed; media into the public `/uploads/media` bucket, HR/task docs into private
  storage with per-read audits); the console UIs for these three surfaces show registry
  metadata — the in-panel upload widgets are Stage 7 polish.
- Task attachments reuse private document storage; inline preview is download-only until
  the hardening-stage viewer.
- Notification delivery tracking counts attempts/provider responses but a dead-letter
  requeue UI is a hardening task (failed rows are visible in the outbox today).
- BackupLog records executions performed outside the app (documented ops procedure) —
  automating actual backup execution is infrastructure work outside the app boundary
  (DEPLOYMENT.md).
- Announcement email/SMS fan-out follows per-user preference matrices but sends through
  the console transport until OD-04/OD-05 providers are chosen.
- Org chart renders lists/trees, not a graphical diagram — a visual chart is polish, not
  structure.

### Next stage

**Stage 7 per the owner's next prompt.** Stage 6 code is frozen until then.

---

## Stage 5 — Finance, Accounting and Financial Transparency ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's STAGE 5 prompt (12 modules). Builds directly on the
Stage 3 payment/allocation domain, Stage 4 producer ledger & store revenue (D-020…D-024)
and delivers the general double-entry finance module the earlier reports deferred.

### What was shipped

1. **Financial architecture (§1):** the eleven mandated concepts are separate models and
   separate services — `PaymentTransaction` (Stage 3), `Donation`, `DonationAllocation`,
   `Expense`-family transactions, `SupportDisbursement`, `Order`/`OrderItem` sales
   revenue, `ProducerEntitlement`/`ProducerPayout`, `Refund`, `BankStatementLine`,
   `FinancialTransaction`+`LedgerEntry` (accounting), and 11 report kinds. Nothing is
   interchangeable; every posting carries `(refType, refId, refNo)` traceability back to
   its source record. Double-entry implemented per **D-025**: every posted
   `FinancialTransaction` has balanced `LedgerEntry` sides (debitToman Σ = creditToman Σ,
   enforced in `postOnce`), integer Toman minor units everywhere (`amountToman: Int`),
   **no floating-point money anywhere**.
2. **Chart of accounts (§2):** configurable hierarchical `FinanceAccount` tree (code
   prefixes, `parentAccountId`, five classifications asset/liability/equity/income/
   expense, `normalSide`, `kind`, leaf-only posting via `isPostable`); seeded 37-account
   CoA (1010 banks, 1021 cash, 1030 gateway clearing, 2100 producer payable, 2201–2203
   restricted funds, 3100 net assets, 4101+ income, 5100+ expenses). `AccountingPeriod`
   with open/closing/closed lifecycle, overlap rejection (409), close validation and
   **posting into a closed period is refused**.
3. **Financial transactions (§3):** `FinancialTransaction` supports all seven kinds
   (income | expense | transfer | refund | adjustment | payment | disbursement) with
   unique `FTX-1405-#####` reference, date, integer amount, currency `IRT`, description,
   source/destination labels, category (lookup), related entity (`refType/refId/refNo`),
   supporting documents (`FinanceDocument`, private storage + checksum), creator,
   approver(s), status machine `draft → pending_approval → approved|rejected → posted →
   reversed` and a full `TransactionEvent` audit history. Posted originals are immutable;
   **reversal = a new mirror transaction** linked by `reversedByTxnId` (D-025).
4. **Approval workflows (§4):** configurable policy stored in `SystemSetting`
   (`finance.approval_policy`: per-kind thresholds, low-value single approval, high-value
   two-level chain CEO at L2); `requiredApprovals()` computes the level set per
   transaction; **creator can never approve their own transaction** and the same
   approver cannot sign twice (service + DB guards, verified); sensitive kinds
   (`adjustment`, `refund` — `SENSITIVE_KINDS`) always require the full chain with audit trail.
5. **Support disbursement (§5):** `SupportDisbursement` `DSB-1405-####` executes APPROVED
   assistance — installments (`installmentNo/installmentCount`, scheduled dates), payee
   snapshot, payment method (bank_transfer/cash/pos), bank reference, receipt number,
   approval (SoD: creator ≠ approver ≠ payer), and a transactional **over-payment guard**:
   Σ(pending+approved+paid) ≤ approved assistance balance (rejection verified in
   integration). Paying posts the ledger transaction (`postingKind=disbursement`) and
   updates case paid/remaining amounts; reconciliation via bank reference.
6. **Bank reconciliation (§6):** `BankAccount` (masked account/IBAN — full numbers never
   stored), statement imports `BSI-1405-####` (CSV format documented in-module;
   checksum-deduped), `BankStatementLine` matching by amount + date window + reference
   number + bank identifier with suggested candidates; **manual-first reconciliation with
   audit trail** (`matchRule`, matchedBy/At), re-match refusal, explicit `ignored` state;
   **an unmatched line stays unmatched — never auto-invalidated** (STAGE 5 §6); book
   balance vs statement delta surfaced on the dashboard.
7. **Financial dashboard (§7):** `/office/finance` shows total income, total expenses,
   donations, campaign funding, case disbursements, store revenue, producer liabilities,
   bank balances, pending approvals and unreconciled counts — plus the mandated
   distinction between **accounting balances (ledger), available cash (bank book minus
   in-flight) and restricted funds (2201–2203 liability funds)**.
8. **Transparency module (§8):** public `/transparency` page + `GET /api/v1/public/
   transparency` render **only the currently published snapshot** (aggregate payload
   re-scanned for privacy on every read) with **all nine mandated publication items** as
   configurable scope flags: donation totals, expense totals, campaign financial
   progress, case funding progress, income/expense summaries, summary financial
   statements (A = L + E + I − X asserted), owner-curated audit-report entries
   (`transparency.audit_reports` — nothing auto-exposed), store revenue, transaction
   counts and the reporting period. No donor details, no beneficiary identities, no bank
   numbers, no confidential documents — enforced by the whitelist scanner (D-029).
9. **Transparency pipeline (§9):** `TransparencySnapshot` `TRS-1405-##` one-way workflow
   `draft → validated → reviewed → approved → published → archived` — build (aggregate
   engine) → validate (privacy scan + ledger balance gate) → review (CEO, SoD: creator
   barred) → approve (CEO only) → publish (`transparency.publish`, publisher ≠ approver,
   previous publication auto-archived = **history retained**). The public module reads
   only published snapshot rows — never internal accounting tables.
10. **Auditor portal (§10):** `/office/audit-fin` — read-only console (transactions with
    entries/approvals, disbursements, statement lines, snapshot validation) + permitted
    report export (`finance.report.export`) + `AuditFinding` `AFD-1405-##` workflow
    (auditor records → finance acknowledges/resolves → auditor closes). Auditors hold **no
    mutating finance permission**; transaction create/reverse are denied (verified).
11. **Financial reports (§11):** all 11 kinds live under `GET /api/v1/office/finance/
    reports?kind=…` with date/category filters, CSV export (`finance.report.export`) and
    permission-gated access (`finance.report.view`): income statement, balance sheet
    (asserts A = L + E), cash flow, donations, campaigns, expenses, case disbursements,
    producer payouts, bank reconciliation, general ledger (totals balance) and period
    comparison.
12. **Testing (§12):** unit suite `tests/unit/stage5.test.ts` (38 tests) + integration
    `scripts/stage5_verify.mjs` (**127 checks**) — accounting integrity, double-entry
    balancing, allocation/posting consistency (idempotent sync), approval policies + SoD,
    reversals, refunds, bank reconciliation, publication permissions (privacy scanner +
    public API denials) — see Verification.

### Verification

| Item | Result |
|---|---|
| Unit tests (`bun test`) | **163/163** (38 stage-5: double-entry balancing, approval policy thresholds/SoD, disbursement balance guard, CSV parser, privacy scanner incl. phone-shape precision + new §8 sections, workflow maps, code generators, posting-account ↔ CoA constants) |
| Integration (`scripts/stage5_verify.mjs`) | **127/127** — posting sync (500 donation incomes) idempotent; restricted donation → liability fund credit; manual double-entry with configurable approval chain (creator barred, repeat signature barred, CEO L2); rejection flow; auditor read-only denials; reversal mirror keeps ledger balanced (−2M expense exact); disbursement lifecycle with SoD + over-payment refusal + case paid-amount update; bank import dedupe, candidate matching, manual match audit trail, unmatch, ignore, book-balance delta; guest checkout → revenue + producer accrual postings; refund contra-income posting (balanced); **all 11 reports** incl. A=L+E and GL balance; transparency full pipeline with SoD gates, public API exposure rules, statement identity A = L + E + (I − X), version archiving; auditor finding lifecycle; period close + closed-period posting refusal + overlap rejection; CoA tree + create/duplicate denials; 8 office pages render + 307 denials; mirror + `/shop` regression |
| Stage 1–4 regression | **51/51 · 92/92 · 115/115 · 130/130** still green |
| Lint | 0 errors / 0 warnings |
| Build | `next build` ✓ compiled successfully (standalone output) |

### Notable fixes found by verification

- **Transparency pipeline was inoperable end-to-end:** `actOnSnapshot` looked actions up
  in the status→status flow map (`TRANSPARENCY_FLOW["validate"]` = undefined →
  "Unknown action"), so validate/review/approve/publish always failed. Fixed with an
  explicit action→target-status map (`ACTION_TARGET_STATUS`) + `SnapshotAction` type;
  the full 6-gate pipeline now runs green.
- **Disbursement approve AND pay guards double-counted their own amount:** `reserved`
  already contains the disbursement being decided (pending_approval/approved are part of
  reserved), so requiring `remaining ≥ amount` demanded 2× headroom and refused
  legitimate first installments on a fresh case (the approve fix surfaced the identical
  latent bug in the pay guard on the next run). Both actions now check the case-level
  commit: Σ committed excluding self + self ≤ approvedTotal.
- **Privacy scanner false positive:** the generic phone-shape regex flagged public
  campaign titles containing numeric artifacts (epoch-style test slugs, year numbers) —
  tightened `PHONE_SHAPE` to real Iranian phone shapes (`09xx…`, `09xx xxxxxxx`,
  `+98…`) while every genuine mobile/landline still trips the gate (unit tests pin both
  directions).
- **Public statement figures** are signed by account normal side over the same status
  set as the dashboard (posted + reversed — reversed pairs cancel completely), so the
  published summary satisfies assets = liabilities + net assets + income − expenses
  exactly; clamping to zero (first attempt) silently broke the identity.
- **Verify-script idempotency:** period-closing tests now query existing periods and
  pick the newest unused historical year (uid-modulo colliding across runs caused 409
  overlap). Refund fixture selection now requires a donation that already has a posted
  income posting (the posting bridge deliberately declines to post a refund against an
  unposted donation — audit-consistency rule, documented in `posting.service.ts`).
  Suite header documents the elevated rate-limit env for verification runs.

### Known limitations (explicit, non-blocking)

- Statement import supports the documented CSV format (`parseStatementCsv`); OFX/XLSX
  parsers are stubs behind the same import seam until the bank is chosen (OD-01 family).
- The posting sync back-fills in batches of 500 (oldest-first); brand-new donations are
  posted by the payment flow immediately, so sync lag only matters for legacy imports.
- Producer payout **bank file export** rides the producer-payout report CSV; a real bank
  batch-file format arrives with the PSP/bank decisions.
- Refund postings require an existing income posting (else the sync posts net — see
  posting.service comment); a dedicated contra account per gateway clearing cycle is a
  future refinement.
- Real PSP/bank/SMS open decisions (OD-01…) unchanged; the sandbox gateway feeds the
  same posting bridges a real provider will.

### Next stage

**Stage 6 per the owner's next prompt.** Stage 5 code is frozen until then.

---

## Stage 4 — Empowerment, Production, E-commerce, Inventory & Fulfillment ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's STAGE 4 prompt (12 modules). Stage 3 report's
expected "immutable ledger" scope landed as the append-only producer ledger (D-022); a
general double-entry finance module stays a future stage.

### What was shipped

1. **Empowerment programs (§1):** 7 categories via `program_category` lookup
   (vocational_training…business_development); full field set (objectives, audience,
   eligibility, dates, capacity, budget, trainers via `ProgramTrainer`, documents in
   private storage); 6-status lifecycle draft→active⇄paused→completed/cancelled→archived
   with capacity guard at activation; lazy end-date sweep. Verified SoD-style validation
   and Persian UI («توانمندسازی» group live in the sidebar).
2. **Participants (§2):** enrollment of beneficiaries with duplicate (409) and capacity
   guards, attendance (unique per session), skills, assessments (entry/midterm/final/
   practical), certificates `CRT-…` (completion-gated, one per enrollment), employment
   outcomes (referred/interviewed/employed/self_employed), production capability,
   follow-up tasks with completion.
3. **Production (§3):** workshops, work orders (`WO-…`, 6 states incl. quality_hold,
   material+other costs), tasks assigned to producers (`PTK-…`, start/progress/submit/
   approve/reject with producer notifications), QC inspections (fail/rework → quality
   hold), material consumption through the inventory engine, finished-goods registration
   (`production_output` movement, moving-average unit cost back-posted to the product).
4. **Products (§4):** catalog with categories (seeded to the site's 10 shop categories),
   kinds physical/handmade/made_to_order/limited_stock, SKU/slug, specs, weight/dimensions,
   shipping notes, variants, bundles, bulk-pricing tiers, images (`/uploads/products`,
   magic-byte sniffed), **publish SoD: the last editor cannot publish**, archive;
   availability computed from live inventory; made-to-order lead times.
5. **Producer revenue share (§5, D-021/D-022):** versioned policies (product → category →
   producer → global resolution; lines must sum to 100%); every sale snapshots policy id/
   version/percentages/basis; entitlement per order line with pending→approved→payable→
   paid (+ reversed/adjusted) and append-only event history; **`ProducerLedgerEntry` is an
   append-only signed ledger** — statements are Σ rows, balances never overwritten;
   payouts are batches (finance creates, CEO approves — creator cannot approve, pay marks
   entitlements paid and writes the negative entry). Return window guards payable.
6. **E-commerce (§6, D-024):** the real storefront lives at `/shop` (catalog with search/
   categories/sort/pagination, product pages with maker stories, persistent cart, checkout
   with server-side repricing + shipping cost, order tracking) — integrated with the
   public site's visual language; the frozen mirror stays untouched and its simulated shop
   section is historical. Payments ride the Stage-3 gateway pipeline end-to-end.
7. **Orders (§7):** the mandated 12-state lifecycle with a validated transition map +
   full history; partial fulfillment via `OrderItem.fulfillStatus`; auto invoice
   (`INV-…`) on verification; cancellation releases reservations; returns
   (`RET-…`): customer files on own delivered order → approve → receive (restock via
   `sale_return`) → refund (order refunded, producer earning reversed through the ledger).
8. **Inventory (§8, D-023):** warehouses, storage locations, raw materials + finished
   goods, receipts/issues/transfers/adjustments as documented operations fanning into an
   append-only movement ledger with balanceAfter; **atomic conditional decrements** make
   overselling impossible (proven by a parallel-checkout test); checkout reservations with
   payment-window TTL; moving-average valuation report; reorder thresholds; negative stock
   requires the explicit `inventory.allow_negative_stock` setting.
9. **Shipping (§9):** methods (post/tipax/pickup seeded) with base+per-kg and free-over
   costs computed server-side; shipments (`SHP-…`) with tracking numbers via a
   `ShippingProvider` abstraction (manual carrier today — Iranian post/logistics plug in
   later); shipment status mirrors onto orders (in_transit→shipped, delivered→delivered,
   returned→returned).
10. **Store dashboard (§10):** live KPIs — total/pending orders, sales, best-sellers,
    low-stock, production backlog, producer earnings/pending payouts, open returns;
    store-manager role cards flipped from "pending" to live aggregates.
11. **Producer portal (§11):** `/account/producer` gated by `UserRole(PRODUCER,
    scopeType="producer", scopeId)` + the `producers.portal_enabled` switch; one-time
    password-set token on enable (same UX as sponsor reps); producers see ONLY their own
    tasks/products/earnings/ledger; start/progress/submit actions feed the office review
    flow; disable revokes the scoped role immediately.
12. **Payments for orders (§4 of Stage 3 reused):** `PaymentTransaction` generalized
    (D-020) — subject-aware callbacks keep signature→amount→idempotency→expiry semantics;
    duplicate signed callbacks are `already_verified` no-ops; forged callbacks audited and
    redirected as rejected; failed payments cancel the order and release reservations;
    guest idempotency keys honored.

### Verification

| Item | Result |
|---|---|
| Unit tests (`bun test`) | **125/125** (23 new: order 12-state map, program/production lifecycles, shipping math, movement kinds, checkout Persian-digit validation, policy schema, producer-task schema, stage-4 code generator shapes) |
| Integration (`scripts/stage4_verify.mjs`) | **130/130** — storefront catalog (drafts hidden), guest checkout + hosted payment page + signature-verified settlement, idempotent replay, forged + duplicate callbacks, auto invoice, payment failure → cancel + reservation release, 12-state transitions incl. invalid-transition rejection, role denials, shipment lifecycle consuming reservations, sale movements, entitlement math (70% snapshot per line), payout SoD + ledger, customer return → restock + refund + earning reversal, inventory over-issue rejection, receipt/adjustment/transfer, parallel-checkout oversell prevention (reserved ≤ onHand invariant), work orders/tasks/QC/finished goods, producer portal isolation (foreign task blocked; non-producer denied), program enrollment dup/capacity guards, attendance/assessment/certificate, product publish SoD, store dashboard aggregates, 13 audit action families, mirror regression |
| Stage 1 regression | **51/51** still green |
| Stage 2 regression | **92/92** still green |
| Stage 3 regression | **115/115** still green (one fix: reconciliation report is now subject-aware for order transactions) |
| Lint | 0 errors / 0 warnings |
| Seed | idempotent; 9-series demo fixtures (workshop WSH-9001, producers PRC-9001..3 incl. portal account `producer@noorehsan.local / NecProduce!2026x`, 2 raw materials, 4 products, categories, shipping methods, default policy RSP-9001, program PRG-…-901 + 2 enrollments, inventory@/empower@ demo staff) |
| Browser/mirror | mirror 200 with `#shop` intact; `/shop`, `/shop/[slug]`, `/shop/checkout` render 200; all 10 office pages render for authorized roles and 307-redirect for unauthorized (deny-by-default) |

### Notable fixes found by verification

- `reconciliationReport` (Stage 3) crashed on order-subject transactions
  (`tx.donation.status` with null donation) — made subject-aware; stage-3 suite green again.
- `nextCertificateNo` crashed when every enrollment certificate was NULL (max+1 parse on
  null) — generator now filters non-null codes.
- Enrollment duplicate check ran after the capacity guard (409 was masked by a 400) —
  reordered so duplicates surface as conflicts first.
- Publish SoD tightened: the creator who never handed off is also barred from publishing.
- Concurrent-checkout acceptance asserts integrity invariants (≥1 winner, losers fail
  loudly, reserved ≤ onHand) rather than a brittle exact win-count — SQLite's single-writer
  lock makes exact counts scheduling-dependent (R-09).

### Known limitations (explicit, non-blocking)

- Variant-level inventory: variants carry SKU/price/weight; stock is tracked at product
  level in v1 (variant-level balances are a hardening task).
- Producer portal lacks a self-service registration — accounts are minted by the office
  (one-time token), matching the sponsor-rep pattern.
- Shipping provider is the manual console carrier (D-024 seam ready for پست/تیپاکس APIs);
  no real PSP yet (OD-01) — the sandbox gateway simulates the PSP faithfully.
- Payout execution records a reference + ledger entry; actual bank-file export for payout batches arrives with the finance stage.
- Returns refund via recorded gateway reference (manual provider) — automated PSP
  reversal hooks land with the real provider.
- The mirror's `#shop` section remains the old localStorage simulation (frozen by D-003);
  `/shop` is the real store. Optionally patching the homepage CTA to point at `/shop` is
  a content decision for the owner.

### Next stage

**Stage 5 per the owner's next prompt.** Stage 4 code is frozen until then.

---

## Stage 3 — Donors, Donations, Campaigns and Corporate Sponsorship ✅ COMPLETE

**Date:** 2026-11-09 · **Per:** owner's STAGE 3 prompt (ROADMAP S4 scope minus the immutable
ledger, which ships with the next stage prompt)

### What was shipped

1. **Donor management (§1):** `DonorProfile` persona over the registry Person (no duplicate
   accounts — donor code `DON-#####`), lifetime/year totals computed from verified gifts,
   one-time + recurring + anonymous donations, campaign participation, case-specific support,
   auto-issued receipts, office-managed communication preferences, donor segments
   (`DonorSegment`), interaction history riding the registry `InteractionLog`. Channels:
   online gateway, bank transfer, POS, cash, in-kind, recurring-auto.
2. **Donation types (§2):** general / case / campaign / recurring / corporate / in-kind with
   an explicit `restriction` tag (unrestricted | case | campaign | program) and a hard
   monetary vs non-monetary split (`isMonetary`; in-kind carries description + estimated
   value and never enters money math or allocations).
3. **Campaign management (§3):** full field set (cover image with magic-byte sniffed upload,
   goal, dates, beneficiary-case links, target audience, preset donation options, visibility,
   terms) and the 8-status lifecycle draft → pending_approval → scheduled/active → paused →
   completed/cancelled → archived (D-019). Approval before publication enforced in the
   service: publisher ≠ owner **even when the owner holds `campaign.publish`**. Lazy sweeps
   (scheduled→active, active→completed at end-date or goal-reached). Collected/remaining
   figures come from the allocation ledger — never frontend counters.
4. **Donation processing (§4, D-018):** gateway abstraction with a documented sandbox
   adapter «بانک آینده‌نگر» (authority token, hosted page, HMAC-SHA256 signed callback,
   15-min TTL, amount-mismatch detection). **Only a signature-valid callback moves a donation
   to `verified`**; duplicate/replayed callbacks are no-ops; forged callbacks are audited and
   redirected as rejected; the result page polls server truth. Office-recorded gifts
   (bank/POS/cash) are evidence-based verified-at-entry with actor audit. Receipts
   auto-issue on verification (one per donation, anonymity honored). Refunds: propose →
   approve (SoD proposer≠approver) → process (gateway reference; blocked while allocations
   active; `refundedToman` + status recompute; original transaction marked reversed).
5. **Allocation management (§5, D-017):** append-only **signed** ledger — positive rows
   allocate, negative rows reverse; nothing is updated/deleted. Over-allocation is
   transactionally impossible (`Σ rows ≤ amount − refunded`); partial allocations and
   reversal-restores work; eligibility follows the restriction tag; restricted gifts
   auto-allocate on verification (system rows); unrestricted funds allocated deliberately.
   `SupportCase.collectedAmountToman` and campaign collected are **derived** (recompute +
   funding-milestone notifications to case workers).
6. **Recurring donations (§6):** monthly/weekly/daily plans with custom amounts, start/end,
   pause/resume/cancel (own + office), provider-side mandate reference only (no card data —
   D-018), charge runner that mints normal donations through the same verification pipeline,
   retry after 3 days, auto-pause after 3 consecutive failures with donor notification.
7. **Corporate sponsorship (§7):** sponsor legal profile (registration/economic/legal
   national id), authorized representatives with one-time password-setup tokens,
   contracts (draft → activate with creator≠activator SoD → complete/terminate),
   generated installment schedules, installment payment → verified corporate donation +
   receipt (idempotent guard), supported-case links, documents in private storage,
   sponsorship milestone notifications (50%/100%).
8. **Corporate sponsor portal (§8):** `/account/sponsorship` — org dashboard, contract
   progress bars, installment tables, downloadable documents (scoped streaming), donation
   history, representatives list. Access is exclusively `UserRole(scopeType="sponsor",
   scopeId=…)`; revocation kills access immediately.
9. **Donor portal (§9):** `/account/donations` (totals, history, receipts, supported
   campaigns/cases, per-event notification preferences) and `/account/recurring` (plan
   management + charge history). Anonymous public attribution everywhere
   («خیر ناشناس»).
10. **Notifications (§10):** preference-matrix dispatch (in-app + email/SMS abstractions via
    `OutboundMessage`, console transport documented) for donation success/failure, recurring
    failure/pause, campaign progress/completion (50/80/100% milestones), case funding
    milestones, sponsorship milestones, refund updates.
11. **Reporting (§11):** donations by period/campaign/case, donor retention, recurring
    statistics, corporate contributions, restricted-vs-unrestricted (+ in-kind separated),
    gateway reconciliation report + immutable closed batches, refund report.
12. **Dashboards/nav:** finance/CEO/auditor dashboard cards flipped to live aggregates;
    sidebar groups activated (خیرین، حامیان سازمانی، کمک‌های مالی، کمپین‌ها، کمک‌های
    مستمر، تخصیص وجه، مغایرت‌گیری درگاه، گزارش‌های کمک‌های مالی); module-status card
    updated honestly (ledger marked Stage 4).

### Verification

| Item | Result |
|---|---|
| Unit tests (`bun test`) | **51/51** (16 new: campaign workflow, recurring date math incl. month-clamp bug found & fixed, HMAC signatures, code generators, notification kinds, validators) |
| Integration (`scripts/stage3_verify.mjs`) | **115/115** — guest+idempotent intent, sandbox payment page, signature-only verification, campaign collected recompute, duplicate/failure-after-success callbacks rejected, forged/unsigned callbacks rejected, allocation constraints (over/zero-balance/partial/reversal/eligibility/unverified), case collected linkage, recurring lifecycle (charge → 3 failures → auto-pause → notify → resume → cancel), anonymous attribution, donor portal isolation, beneficiary portal block, campaign SoD (owner/publisher + comm/publish perms), refund SoD + allocation guard + processing, sponsor rep onboarding (token → password → login), contract SoD + installments + double-pay guard, sponsor data isolation (rep1/rep2/donor/revoked), reports, reconciliation batch, audit coverage (9 action families), mirror regression |
| Stage 1 regression | **51/51** still green |
| Stage 2 regression | **92/92** still green |
| Lint | 0 errors / 0 warnings |
| Seed | idempotent (re-run safe); demo fixtures use 9-series codes so live generators continue after them |
| Browser/mirror | mirror 200; `/donate` Persian RTL 200; office pages render for authorized roles (403-redirect for unauthorized — deny-by-default) |

### Notable fixes found by verification

- Dynamic-route `params` is a Promise in this Next version — 22 new routes now
  `await ctx.params` (stage-2 pattern); caught by integration run.
- `confirmPasswordReset` assumed an existing credential — rep onboarding (credential-less
  users) now works via upsert (password-set token flow).
- Campaign actions passed verbs where the workflow expects target statuses (pause→paused …).
- Recurring monthly `nextChargeDate` skipped the current month — fixed + unit-tested.
- `formatMoney` was imported from the wrong module in a Stage-2 panel (latent crash) — fixed.

### Known limitations (explicit, non-blocking)

- **Immutable financial ledger not yet built** (roadmap Stage 4): donations/allocations are
  append-only, but the double-entry ledger, `LedgerEntry`/`ReversalEntry` and
  `finance.transaction.*` approvals arrive with the owner's next prompt.
- Sandbox gateway only (no real PSP — OD-01); console email/SMS transport (OD-04/OD-05);
  rate limiter remains per-process (R-09).
- Program-target allocations are structurally modeled and explicitly rejected until
  empowerment programs ship (Stage 5); campaign supporters list shows recent gifts only.
- Charge runner is invoked by the office (`recurring.manage`) / tests; a system cron
  scheduler is a hardening-stage task (same entry point `runDueCharges`).
- Demo fundraising fixtures (3 donors, sponsor + rep `rep@noorehsan.local /
  NecSponsor!2026x`, 2 campaigns, 9 donations, 1 plan, contract CTR-…-9001) are seeded and
  documented; removable before go-live.

### Next stage

**Stage 4 per the owner's next prompt** — expected: immutable financial ledger
(`LedgerEntry`/`ReversalEntry`, finance approvals), per ROADMAP. Stage 3 code is frozen
until then.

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
