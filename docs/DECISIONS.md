# DECISIONS (ADR LOG) — Noor Ehsan Fatemi Charity Management System

> Architecture Decision Records. Append-only; new entries get the next number. Never delete;
> supersede with a new entry referencing the old one.

---

## D-001 — Build on the existing platform repository (no new codebase)

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted

**Context:** Master spec §7 forbids replacing the existing stack without documented
justification and requires preserving working functionality.

**Decision:** Continue in `/home/z/my-project` (platform scaffold: Next.js 16 + TS + Tailwind 4
+ shadcn/ui + Prisma). Justification for NOT creating a new codebase: the repository is
already the live deployment vehicle for the public website (rewrites + `public/site`), the
stack satisfies every engineering standard in SPEC §8, and the scaffold ships the required
UI/form/table/chart primitives. A new codebase would orphan the working deployment pipeline.

**Consequences:** The template parts (layout, schema, hello-world) get productized in place
(D-006, Stage 1). No stack replacement occurs at any stage; any future engine change needs a
new ADR (see D-004).

---

## D-002 — Keep the static mirror serving `/` until Stage 7 absorption

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted

**Context:** The public website is live and owner-approved at
https://noor-ehsan-fatemi.space-z.ai; the original SSR source is lost (TECHNICAL_ASSESSMENT
§8.2), so the mirror is the only servable artifact of the website today.

**Decision:** Stages 1–6 leave the mirror + rewrites in place; the app grows real routes
alongside. Stage 7 rebuilds public pages as database-driven app routes, passes a parity
checklist, then removes the rewrites and retires `public/site`. The `download/` static
packages remain published artifacts (frozen at v1.2.0) for the owner's GitHub/hosting use.

**Consequences:** The public site's content is frozen (compiled chunks) until Stage 7 —
accepted trade-off for continuous availability. Requires D-003 to make room for app routes.

---

## D-003 — Narrow the `/_next/static` wildcard rewrite to an explicit mirror asset list

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted — to implement in Stage 1 (first task)

**Context:** TECHNICAL_ASSESSMENT §8.1 — the `beforeFiles` wildcard
`/_next/static/:path* → /site/_next/static/:path*` shadows this app's own build assets; any
new app route would 404 on its chunks.

**Decision:** Replace the wildcard with explicit rewrites for the mirror's frozen asset list
(9 JS chunks incl. turbopack, 1 CSS, 4 Vazirmatn woff2), verified against
`public/site/_next/static/**`. All other `/_next/static/**` requests fall through to the
app's real assets. A probe script asserts both `/` (mirror) and an app route resolve; it runs
in the Stage 1 exit checklist and every later stage's regression step.

**Consequences:** The list is version-locked to mirror v1.2.0; upgrading the mirror requires
regenerating the list (documented in `next.config.ts`). The `/images/*`, `/custom/*`,
`/logo.svg`, `/` rewrites stay as-is (no collision with app assets).

---

## D-004 — SQLite stays the database; PostgreSQL only with a new ADR

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted

**Context:** Spec §7: no stack change without documented justification. The platform provides
SQLite via Prisma (`db/custom.db`); no Postgres/Redis services exist in the environment
(probed Stage 0).

**Decision:** SQLite with WAL + `busy_timeout`, tuned for a charity-scale workload; the
ledger/inventory designs use explicit transactions and append-only patterns (SPEC §10) that
keep write contention short. Migration to PostgreSQL requires a documented need (e.g.
sustained write concurrency beyond WAL capacity) recorded as a new ADR — Prisma makes the
switch mostly a provider change, but it is NOT taken by preference.

**Consequences:** Stage 11 includes a load sanity check on WAL; backups cover `db/custom.db`.

---

## D-005 — Authentication engine: finalize in Stage 2 with implementation evidence

**Date:** 2026-11-08 (Stage 0) · **Status:** Deferred to Stage 2 (deliberate)

**Context:** Spec §4 demands dual portals with separate session boundaries — a hard product
requirement. The repo ships `next-auth@4.24` (unused). next-auth v4 has known App-Router
frictions and single-session assumptions; the dual-portal model needs portal-scoped cookies,
`StaffMembership` gating, and independent revocation.

**Decision:** Stage 2 implements the portal/session model behind a thin `lib/auth` facade and
evaluates next-auth v4 vs a custom DB-backed session layer against the SPEC §4 acceptance
tests; the outcome is recorded here as D-005-final. The facade keeps either choice swappable
without touching route code.

**Consequences:** No auth code exists before Stage 2 (nothing to migrate); the evaluation
criterion is the spec's dual-portal isolation, not library preference.

---

## D-006 — Persian/RTL productization of the app shell

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted — implemented Stage 1

**Context:** The template layout is English/LTR with Google-hosted Geist fonts — wrong for a
Persian product and a build-time network dependency (also against the site's zero-external-
request principle that keeps it Iran-accessible).

**Decision:** Stage 1 replaces the root layout with `lang="fa" dir="rtl"`, local Vazirmatn
woff2 (already in the repo), Persian metadata, and brand tokens extracted from the public
website (teal `#0f766e`, amber `#92400e`). Safe for the live site because the mirror at `/`
bypasses the app layout entirely (static file). Engineering artifacts (logs, comments, API
contracts, commits) remain English per SPEC §8.

**Consequences:** `next/font/google` usage ends; typography identical to the public website.

---

## D-007 — Payments: adapter interface + mock adapter until real credentials

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted

**Context:** The public site's gateway is a client-side simulation («بانک آینده‌نگر»,
always-succeed test card). No PSP credentials exist. Spec §10 requires idempotent,
transaction-safe payment processing regardless of provider.

**Decision:** `modules/payments` defines a `PaymentGateway` adapter interface (initiate,
verify, reconcile callbacks). Stage 6 ships a mock adapter that reproduces today's test-gateway
UX for parity; a real adapter (PSP chosen by the owner — ROADMAP §4 item 1) drops in later
without touching order/ledger logic. Payment recording is idempotent by key; verification is
server-side only.

**Consequences:** No real money can move until the owner provides credentials; test mode is
explicitly labeled in the UI and docs.

---

## D-008 — Repository discipline on top of platform snapshots

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted

**Context:** Git history is platform-generated (UUID messages, `main` branch, no remote).
Rewriting it is impossible and unnecessary.

**Decision:** From Stage 1 onward: Conventional Commits in English, one logical change per
commit, stage-scoped branches off `main` merged back with the stage report; docs updated in
the same stage. The platform may keep snapshotting on top; that is additive and harmless.

**Consequences:** Meaningful history begins at Stage 1; the UUID past stays untouched below.

---

## D-009 — Prisma migrations from day one; `db push` only for throwaway scaffolding

**Date:** 2026-11-08 (Stage 0) · **Status:** Accepted

**Context:** Spec §8 requires database migrations; the template's `db:push` script invites
schema drift.

**Decision:** Every schema change lands as a `prisma migrate` migration with a descriptive
name; `db push --accept-data-loss` is banned in all stage paths. Fresh-database migration
verification is part of every stage exit checklist (ROADMAP §0).

**Consequences:** `db/custom.db` always reconstructable from migrations + seeds; backups
remain a safety net, not the source of truth.

---

## D-010 — Stage 0 deliverable set expanded: full design baseline authored at Stage 0

**Date:** 2026-11-09 (Stage 0 revised) · **Status:** Accepted

**Context:** The owner's formal STAGE 0 prompt (2026-11-09) requires, already in Stage 0:
technical assessment, architecture document, Mermaid domain & ER diagrams, initial database
design, complete role-permission matrix, navigation/routing specification, API design
standards, security architecture, sequential roadmap, risk register, and unresolved
decisions — saved under `/docs`, with implementation still forbidden.

**Decision:** Author the complete baseline now: `WEBSITE_ANALYSIS.md`,
`BOUNDED_CONTEXTS.md` (20 contexts + context map), `DATA_MODEL.md` (logical model + ER
diagrams + integrity/classification), `RBAC_MATRIX.md` (initial complete matrix),
`API_SPECIFICATION.md` (standards + endpoint map), `NAVIGATION_AND_ROUTING.md`,
`UI_UX_ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `RISK_REGISTER.md`,
`OPEN_DECISIONS.md`. This supersedes the earlier plan of deferring
DATA_MODEL/RBAC_MATRIX/API_SPECIFICATION to Stage 2 — those stages now *verify and extend*
the existing documents instead of authoring from scratch.

**Consequences:** Stage 1–2 effort shifts partly to verification (schema == model, matrix
== seeds); any deviation between these documents and landed code must be reconciled in the
same stage and recorded here. The original Stage 0 report (2026-11-08) remains valid for
the inspection facts; the 2026-11-09 addendum in TECHNICAL_ASSESSMENT records
re-verification.

---

## D-011 — Owner's STAGE 1 merges ROADMAP stages 1+2

**Date:** 2026-11-09 (Stage 1) · **Status:** Accepted

**Context:** `ROADMAP.md` split the foundation (brand system, D-003 fix, libs) and the
security backbone (identity/auth/RBAC) into Stage 1 and Stage 2. The owner's STAGE 1 prompt
covers both in one stage: identity model, dual-portal auth, RBAC engine, admin shell,
role-aware dashboards, user administration, audit logging, tests.

**Decision:** Execute the owner's STAGE 1 as ROADMAP S1+S2 combined. The remaining roadmap
stages (3–11) keep their numbering; the foundation tasks of S1 (D-003 fix, RTL shell,
Jalali/money/config libs, lint baseline) and all S2 tasks shipped together.

**Consequences:** Stage numbering in `DEVELOPMENT_PROGRESS.md` follows the owner's prompts;
the roadmap table is re-labeled per stage report.

---

## D-012 — Role catalog expanded to the owner's 17 internal + 5 public roles

**Date:** 2026-11-09 (Stage 1) · **Status:** Accepted

**Context:** Stage 0 seeded the matrix with 10 internal roles; the owner's STAGE 1 prompt
lists 17 internal + 5 public roles and requires roles to be configurable.

**Decision:** Seed the owner's catalog exactly (`RBAC_MATRIX.md` §2). Mapping: the five
Stage 0 compound roles split into the owner's finer-grained ones (e.g. `FIN_OFFICER` →
`FINANCE_MANAGER` + `FINANCE_OFFICER`; `PR_EDITOR` → `COMMUNICATION_MANAGER` +
`CONTENT_MANAGER`); `PRODUCT_MANAGER` intentionally does **not** get `product.publish`
(separation of duties keeps publish with CEO); `REPORT_VIEWER` is new (`report.view` only).
`BENEFICIARY_PORTAL`/`SPONSOR_REP` renamed `BENEFICIARY`/`CORPORATE_REPRESENTATIVE` and
`CORPORATE_SPONSOR` added. Roles and mappings are DB data — configurable without deploys.

**Consequences:** `RBAC_MATRIX.md` §2 rewritten; SoD pairs unchanged; seeded registry = 107
permissions / 22 roles.

---

## D-013 — Authentication stack: custom DB-backed sessions (not next-auth v4)

**Date:** 2026-11-09 (Stage 1) · **Status:** Accepted (resolves the D-005 evaluation)

**Context:** D-005 kept next-auth v4 vs a custom session layer open pending evidence
against SPEC §4 acceptance tests: portal isolation, staff-membership gating, independent
revocation, per-session device visibility, audit integration, and the API envelope.

**Decision:** Custom implementation in `src/lib/auth/*`: argon2id credentials, opaque
256-bit tokens (only sha256 stored), portal-scoped cookies `nec_pub`/`nec_office` with
independent idle/absolute lifetimes, DB rows as the single session truth, TOTP MFA
(RFC 6238) hand-rolled with RFC-vector tests, double-submit CSRF, per-IP + per-identity
rate limits, per-account lockout with exponential backoff. next-auth v4 was not used: its
JWT/adapter model does not map to per-portal cookies + StaffMembership gating without
fighting the framework.

**Consequences:** `next-auth` remains an unused dependency (removal candidate at the next
dependency audit); all auth code is ours and fully tested.

---

## D-014 — Every permission denial is audited (reads included)

**Date:** 2026-11-09 (Stage 1) · **Status:** Accepted

**Context:** Stage 0 wording audited denials of *mutating* permission checks only. The
owner's STAGE 1 test list includes "unauthorized API calls → audit records".

**Decision:** `requirePermissionApi()` writes an `access.denied` AuditLog row (actor, role
snapshot, permission code, requestId, IP, UA) before raising 403 — regardless of method.
Load testing the audit table's write volume belongs to Stage 11 hardening.

**Consequences:** Audit queries filter on `action=access.denied`; the admin audit page
surfaces them by default. Volume is bounded (denials are anomalous by design).

---

## D-015 — Households reference Person; no FamilyMember duplicate entity

**Date:** 2026-11-09 (Stage 2) · **Status:** Accepted

**Context:** DATA_MODEL §5 sketched `FamilyMember` with embedded name/nationalId columns,
which contradicts §1's binding rule that natural-person attributes exist only in `Person`.

**Decision:** `HouseholdMember(householdId, personId, relation, isHead, joinedAt, endedAt)`
references Person. Members without their own records (e.g. minors) get Person rows with
nullable nationalId. Active membership is unique per person (one active household), ended
memberships are kept as history, and duplicate-membership conflicts return 409.

**Consequences:** DATA_MODEL §5 [3] corrected; person profiles show household + directed
`PersonRelationship` ties; merges move/merge memberships safely (clash → ended row).

---

## D-016 — Workflow & categories: code-owned maps + DB-configurable parameters

**Date:** 2026-11-09 (Stage 2) · **Status:** Accepted

**Context:** The owner requires a *configurable* case workflow and configurable case
categories, while keeping transitions auditable and testable.

**Decision:** Transition graphs (`CASE_WORKFLOW`, `BENEFICIARY_TRANSITIONS`) and the
transition→permission mapping live as typed, unit-tested constants (workflow shape changes
ship in code); *parameters* are DB-configurable: case categories/statuses vocabularies are
`LookupValue` rows (SADMIN `lookup.manage`), the high-value approval threshold and
duplicate-detection rules are `SystemSetting` rows. Rejection requires `case.approve`
(authority decision); closure requires `case.close` + a reason; high-value (≥ threshold,
default ۲۰٬۰۰۰٬۰۰۰ تومان) requires a CEO L2 approval row; creator≠approver (SoD) and
proposer≠approver are enforced in services with regression tests.

**Consequences:** Workflow changes are one diff + tests; category additions need no deploy;
all transitions write append-only history + audit events.

---

## D-017 — Allocations are the single funding truth (append-only ledger)

**Date:** 2026-11-09 (Stage 3) · **Status:** Accepted

**Context:** Donations are restricted (case/campaign/program) or unrestricted; the owner
requires transparent allocation, over-allocation prevention, partial allocation and a full
history of allocations/adjustments/reversals, tracked *separately* from payment
transactions. Case `collectedAmountToman` was deliberately left at zero in Stage 2 until
donations linked.

**Decision:** `DonationAllocation` is an **append-only signed ledger**: positive rows
allocate, negative rows reverse; nothing is ever updated or deleted. `Σ rows per donation ≤
donation.amount − refunded` is enforced transactionally (partial allocations natural).
Downstream balances are *derived*: `SupportCase.collectedAmountToman` and campaign
collected figures are recomputed from `Σ rows per target` — never independently incremented.
Eligibility follows the donation's restriction tag (case-restricted → only its case;
campaign-restricted → only its campaign; program → Stage 5; unrestricted → any active
target or general pool). Restricted gifts auto-allocate fully on gateway verification
(system rows, `createdById = null`); unrestricted funds are allocated deliberately by
finance (`donation.allocation.manage`). Refund processing is blocked while any allocation
row is active.

**Consequences:** full audit trail by construction; recompute is idempotent; campaign
progress and case funding milestones are computed at the same choke point; reports
(collected-by-campaign / by-case) read one source of truth. Verified by
`stage3_verify.mjs` §4–5.

---

## D-018 — Payment abstraction with a signed sandbox gateway; provider-token recurring

**Date:** 2026-11-09 (Stage 3) · **Status:** Accepted

**Context:** No real PSP credentials exist yet (OD-01). The owner's STAGE 3 forbids
treating frontend success as proof of payment, requires idempotent callback handling and
forbids storing card credentials while still demanding a reliable recurring mechanism.

**Decision:** `src/modules/donations/gateway.ts` defines the PSP seam (initiate → hosted
page → signed callback → server-side verify). The only adapter today is the documented
sandbox gateway «بانک آینده‌نگر» (`nec_sandbox`): authority tokens, HMAC-SHA256 signed
callbacks (`NEC_SANDBOX_SECRET`), amount-mismatch detection, TTL expiry and an explicit
sandbox completion harness. **Only** a signature-valid callback moves
`PaymentTransaction → success` and `Donation → verified`; duplicate/replayed callbacks are
no-ops; forged or mismatched callbacks are audited. Recurring plans store ONLY an opaque
`providerRef` mandate token (never card data); charges mint normal donations that pass
through the same verification pipeline, with retry after `recurring.retry_days` and
auto-pause after `recurring.max_failures` consecutive failures. A real PSP implements the
same contract without touching domain services.

**Consequences:** test mode is honest and clearly labeled («محیط آزمایشی — بدون پول
واقعی»); swapping providers is one adapter; the frontend can never confirm a payment.
Verified by `stage3_verify.mjs` §2–3 and §6.

---

## D-019 — Campaign lifecycle: approval before publication, owner ≠ publisher (SoD)

**Date:** 2026-11-09 (Stage 3) · **Status:** Accepted

**Context:** The owner mandates 8 campaign statuses with approval before publication and
separation-of-duties culture across the platform (Stage 2 SoD pairs).

**Decision:** workflow map `draft → pending_approval → scheduled|active → paused →
completed|cancelled → archived` (reject returns to draft) lives as a typed constant.
`campaign.publish` is a distinct permission from `campaign.create/update`, and the service
rejects approval by the campaign owner even if they hold the permission (double lock).
Lifecycle sweeps are lazy (scheduled→active at `startAt`; active→completed at `endAt` or
goal-reached, detected by the allocation milestone hook D-017). Closing verbs
(complete/cancel/archive) require `campaign.close`.

**Consequences:** no campaign reaches the public donate page without a second-person
decision; all transitions are audited (`campaign.*`) and regression-tested.

---

## D-020 — Payment transactions are subject-aware (donation | order)

**Date:** 2026-11-09 (Stage 4) · **Status:** Accepted

**Context:** Stage 3's `PaymentTransaction.donationId` was a required FK. Stage 4 adds shop
orders that must ride the SAME hardened pipeline (signature → amount → idempotency →
expiry, D-018) — a parallel table would duplicate the security-critical machinery.

**Decision:** `PaymentTransaction` gains `subjectType ("donation" | "order")` with exactly
one of `donationId`/`orderId` set. `handlePaymentCallback` dispatches subject-specific side
effects (donation → receipt + auto-allocation; order → paid + invoice + producer
entitlements + office notification). Intent lookups filter by subject so donation and
checkout idempotency keys never collide. `expireStaleTransactions` cancels either subject
and releases order stock reservations.

**Consequences:** one verification pipeline for all money movement; the frontend success
message is never proof of payment for orders either. Regression-proven by
`stage3_verify.mjs` (donations) and `stage4_verify.mjs` §2–3 (orders).

---

## D-021 — Revenue-share policies are data, versioned and snapshot at sale time

**Date:** 2026-11-09 (Stage 4) · **Status:** Accepted

**Context:** The owner forbids hardcoding percentages and requires per-product/category/
contract policies with the calculation basis, applied percentages and policy version
recorded for every sale.

**Decision:** `RevenueSharePolicy` rows carry `scopeType (global|category|product|
producer)` + `linesJson` (producer/foundation/production_expense/other, must sum to 100).
Editing never mutates a used policy: a new row (`version+1`) becomes the active head and
old rows stay for history. Resolution order: product → category → producer → global.
Each `ProducerEntitlement` snapshots `policyId`, `policyVersion`, the full percentage JSON
and `basisAmountToman` at sale time.

**Consequences:** historical statements can always be re-explained; changing percentages
never rewrites the past. Verified by `stage4_verify.mjs` §5.

---

## D-022 — Producer money is an append-only signed ledger, never a mutable balance

**Date:** 2026-11-09 (Stage 4) · **Status:** Accepted

**Context:** The owner mandates pending/approved/payable/paid producer earnings,
adjustments and payout history with immutable ledger entries — balances must never be
directly overwritten.

**Decision:** `ProducerLedgerEntry` is append-only with signed amounts (`earning` +,
`payout` −, `adjustment` ±, `reversal` −); statements are computed as Σ rows.
`ProducerEntitlement` carries the workflow state (pending → approved → payable → paid,
with reversed/adjusted branches) and every transition appends a `ProducerEntitlementEvent`.
Payouts are batches (create ≠ approve ≠ pay permissions; creator cannot approve). Refunds
write negative `reversal`/`adjustment` entries — history stays intact.

**Consequences:** the producer financial statement is reproducible from the ledger alone;
payout SoD is enforced in the service. Verified by `stage4_verify.mjs` §5–6.

---

## D-023 — Inventory: append-only movements + transactionally-maintained balances with
## atomic conditional decrements

**Date:** 2026-11-09 (Stage 4) · **Status:** Accepted

**Context:** The owner requires transaction-safe inventory, negative stock impossible
unless explicitly authorized, reservations, and full movement history.

**Decision:** `StockMovement` is the append-only ledger (signed qty + balanceAfter);
`InventoryBalance` (itemId × warehouse) is maintained inside the same interactive
transaction as its movements. Every decrement/reservation is an ATOMIC conditional update
(`UPDATE … WHERE qtyOnHand >= need` / `qtyOnHand − qtyReserved >= need`) so concurrent
checkouts can never oversell — losers fail loudly instead of corrupting stock. Checkout
creates `StockReservation` rows with a payment-window TTL; they are consumed into `sale`
movements at shipment, released on cancel/expiry, and returns post `sale_return`
movements. Negative stock requires the explicit `inventory.allow_negative_stock` setting
(default false). Moving-average unit cost is maintained on receipts.

**Consequences:** stock integrity does not depend on lock discipline in application code;
the hard invariant (reserved ≤ onHand) is enforced by the database row condition itself.
Verified by `stage4_verify.mjs` §7 (over-issue rejection + parallel checkout test).

---

## D-024 — Storefront lives at /shop inside the app; shipping behind a provider seam

**Date:** 2026-11-09 (Stage 4) · **Status:** Accepted

**Context:** The owner requires the commerce backend to integrate with the existing public
website — not a disconnected storefront. The frozen mirror (D-003) reserves `/`, `/images/*`
and `/custom/*`; the mirror's own shop section is a pure localStorage simulation.

**Decision:** the real storefront ships as app routes under `/shop` (catalog, product
page, checkout, order tracking) styled after the mirror's visual language; no
`beforeFiles` rewrite claims `/shop`, so the app route wins and the mirror stays frozen.
Legacy product images under `/images/*` are reused read-only; app-owned product/campaign
images live under `/uploads/{products,covers}`. Shipping providers implement a small
`ShippingProvider` seam (today: `manual` console carrier with tracking numbers) so
Iranian post/logistics providers plug in without touching order flows.

**Consequences:** one integrated site; the simulated mirror shop section remains as a
frozen historical page while `/shop` is the real, payment-backed store.

---

## D-025 — Double-entry core: integer minor units, immutable posted originals, mirror reversals

**Date:** 2026-11-09 (Stage 5) · **Status:** Accepted

**Context:** The owner requires a general accounting layer (STAGE 5 §1–§3) that keeps the
eleven financial concepts separate, carries a traceable reference on every operation and
uses a precision-safe monetary representation. Stage 3 already proved append-only
patterns (allocations), Stage 4 the signed producer ledger (D-022).

**Decision:** every posted `FinancialTransaction` carries balanced `LedgerEntry` sides
(Σdebit = Σcredit enforced in `postOnce`, zero-amount refused). All money is **integer
Toman minor units** (`*Toman: Int`) end to end — floats never touch amounts; display
formatting is the only place a separator appears. Posting is idempotent per
`(refType, refId, postingKind)` (the same donation/order/refund/payout can never post
twice). Posted transactions are immutable; corrections create a **mirror reversal
transaction** linked by `reversedByTxnId` (original flips to `reversed`, never edited).
Posting bridges fan in from the business domains: donation income (+ restricted-fund
credits to the 2201–2203 liability funds), order revenue, producer accrual/payout,
donation refunds (contra-income / restricted release) and disbursements; a manual
console lets finance record entries directly under the approval policy.

**Consequences:** the general ledger is always balance-checkable (integration asserts
A = L + E and GL debit = credit), reports derive from one source of truth, and business
flows never hand-maintain balances. Verified by `stage5_verify.mjs` §1–§4, §8.

---

## D-026 — Approval policy is data: threshold bands, CEO gate, creator ≠ approver

**Date:** 2026-11-09 (Stage 5) · **Status:** Accepted

**Context:** STAGE 5 §4 requires configurable approval policies and thresholds, including
separation of duties.

**Decision:** the policy lives in `SystemSetting("finance.approval_policy")` as an array
of bands (`DEFAULT_APPROVAL_POLICY`: ≤50M → 1 approver, ≤200M → 2, above → 2 with a
CEO-level sign-off). `requiredApprovals(amount, kind)` resolves the band; sensitive kinds
(`adjustment`, `refund`) always demand ≥ 2 distinct approvers. The service refuses a
creator approving their own transaction and the same user signing one transaction twice;
every decision writes an append-only `TransactionApproval` + `TransactionEvent` history.
Disbursements additionally separate creator ≠ approver ≠ payer.

**Consequences:** threshold changes are a settings edit, not a deploy; SoD is enforced in
one place for every approval family. Verified by `stage5_verify.mjs` §3, §5.

---

## D-027 — Support disbursements never exceed the approved assistance balance

**Date:** 2026-11-09 (Stage 5) · **Status:** Accepted

**Context:** STAGE 5 §5: paying approved support cases must prevent over-payment against
the approved available balance and support installments.

**Decision:** `SupportDisbursement` executes approved `Assistance` rows (or direct case
payments) as `DSB-1405-####` documents with installments (`installmentNo/installmentCount`,
scheduled dates), payee snapshot, payment method, bank reference and receipt number. The
service recomputes Σ(pending + approved + paid) for the case inside the same interactive
transaction as the create and rejects any amount that would exceed the approved balance;
`paid` rows post their ledger transaction (`postingKind=disbursement`) and roll the case's
paid/remaining figures up from the ledger.

**Consequences:** an over-payment is structurally impossible rather than a UI warning;
remaining amounts are always reconcilable to the ledger. Verified by `stage5_verify.mjs` §5.

---

## D-028 — Bank reconciliation is manual-first; unmatched is a state, not an error

**Date:** 2026-11-09 (Stage 5) · **Status:** Accepted

**Context:** STAGE 5 §6: import statements where formats exist, match on amount/date/
reference/bank identifier, audit every manual action, and never treat an unmatched bank
transaction as automatically invalid.

**Decision:** `BankAccount` stores only masked numbers/IBAN fragments (full numbers are
never persisted). Statement imports (`BSI-1405-####`) are checksum-deduped per account;
the documented CSV format is parsed (`parseStatementCsv`), other formats stay behind the
same import seam until the bank is chosen. Each `BankStatementLine` is `unmatched` /
`matched` / `ignored`; the UI suggests candidates by amount + date window + reference
number + bank identifier, but the match is a human decision recorded with `matchRule`,
matcher and timestamp; re-matching a matched line is refused until it is explicitly
unmatched; `ignored` requires a note. Unmatched lines simply remain open work.

**Consequences:** reconciliation state is fully auditable and reversible; nothing is
silently dropped or auto-invalidated. Verified by `stage5_verify.mjs` §6.

---

## D-029 — Public transparency reads versioned approved snapshots through a privacy scanner

**Date:** 2026-11-09 (Stage 5) · **Status:** Accepted

**Context:** STAGE 5 §8–§9: configurable public publication of financial aggregates with
a controlled pipeline, historical version retention, and an absolute ban on private donor
details, beneficiary identities, bank numbers and confidential documents. The auditor
portal (§10) must be read-only with findings as the only writable artifact.

**Decision:** `TransparencySnapshot` (`TRS-1405-##`) moves one-way through
`draft → validated → reviewed → approved → published → archived`; each gate is a
different actor where SoD applies (creator cannot review/approve/publish; approver cannot
publish; approve is CEO-only; publish needs `transparency.publish`). Validation runs a
**privacy scanner** — a structural whitelist (top-level keys), a forbidden-key regex
(phone/national/sheba/account/iban/card/email/donor/…), length caps and shape checks for
IBAN/bank numbers and Iranian phone numbers — plus a whole-ledger balance assertion;
failing either blocks publication. Publishing archives the previous published snapshot
(versions retained) and the public page + `GET /api/v1/public/transparency` read only the
published row's aggregate payload, re-scanned on every read — never the accounting
tables. Auditors get `finance.audit.view` (read-only console + permitted report export)
and `audit.finding.manage`; `AuditFinding` (`AFD-1405-##`) flows auditor → finance
(acknowledge/resolve) → auditor (close).

**Consequences:** a privacy regression cannot leak through the public surface even if a
builder bug changes the payload shape; transparency becomes a settings-gated scope choice
per period. Verified by `stage5_verify.mjs` §10–§11 and the scanner unit tests.

---

## D-030 — Single foundation, multi-location: org structure without multi-tenancy

**Date:** 2026-11-09 (Stage 6) · **Status:** Accepted

**Context:** STAGE 6 §1 mandates departments, teams, branches/locations, hierarchy, job
positions, reporting relationships and organizational policies, and explicitly says not to
implement unnecessary multi-tenancy for a single foundation.

**Decision:** The foundation stays ONE tenant. `OrgLocation` models branches/operational
sites and is referenced (optionally) by departments, teams, calendar events and employee
records, so additional locations need no structural change. The Stage 1 `Department`
tree remains the org hierarchy; `Team` sits inside a department (+location, +lead);
`JobPosition` carries title/level/family and is assigned on the employee record;
reporting relationships are `Employee.managerId` (self-relation) surfaced in the org
chart payload; `OrgPolicy` documents are versioned by appending rows (older versions
retired, never edited) — code+version uniqueness, full history kept.

**Consequences:** no tenant guards anywhere; adding a branch is data entry, not a schema
change. Verified by `stage6_verify.mjs` §1 (locations/teams/positions, policy v2
append+retire, chart payload).

---

## D-031 — CMS workflow with publish separation of duties; public reads published-only

**Date:** 2026-11-09 (Stage 6) · **Status:** Accepted

**Context:** STAGE 6 §5 requires draft → review → approval → scheduling → publishing →
archiving with role-based content permissions for the public website CMS (pages, articles,
news, success stories, FAQs, banners, media, testimonials, menus, SEO metadata).

**Decision:** `ContentPage` carries the six statuses; transitions are gated per
permission (`content.update` → in_review/draft, `content.review` → approved,
`content.publish` → scheduled/published, `content.archive` → archived) and by SoD:
**the author or last editor can never approve or publish their own revision** — the
reviewer must differ from the author, the publisher must differ from author/last editor
(service-level, verified). Scheduling stores `scheduledPublishAt` (immediate when null)
and the CMS sweep publishes due pages through a `JobRun`-tracked runner. The public site
reads ONLY published rows via `public-cms.service` (list/detail/pages/faqs/banners/menus/
testimonials) — drafts and archived content are unreachable by construction; slugs are
unique and Persian-safe; SEO metadata renders into page metadata. Editing a published
page returns it to draft (new revision, version+1).

**Consequences:** a solo editor cannot self-publish — a second person is structurally
required; public content cannot leak drafts even if route code changes. Verified by
`stage6_verify.mjs` §5 (SoD denials 400, invalid transitions 400, scheduled sweep,
public 404 for drafts).

---

## D-032 — System settings secrets are write-only after initial configuration

**Date:** 2026-11-09 (Stage 6) · **Status:** Accepted

**Context:** STAGE 6 §8 mandates a protected settings module covering foundation info,
currency/timezone/Jalali, gateway, SMS/email, storage, security policies, approval
thresholds, revenue share, campaign configuration and notification defaults — with
secrets never displayed in plaintext after initial configuration.

**Decision:** a code-owned `SETTING_REGISTRY` describes every setting (group, Persian
label, type, secret flag, editability); values live in `SystemSetting` rows. Reads
(`system.settings.manage`) return secrets as a fixed mask (`••••••••`) with a
`configured` flag — **the plaintext value never crosses a read path again**; writes
replace the value and bump the row version. Secret changes are audited as a fact of
change (configured true/false), never the value. Non-editable registry entries
(code-managed settings like `finance.sensitive_kinds`) reject writes with a business
error. A typed internal reader (`getSettingRaw`) is the only plaintext access and is
server-side only.

**Consequences:** a support session or leaked response body can never expose gateway or
provider credentials after setup; rotation = write a new value. Verified by
`stage6_verify.mjs` §7 (masked on read, plaintext absent from every response, non-
editable rejection, 404 for unknown keys).

---

## D-033 — Communication rides provider abstractions; delivery state is always recorded

**Date:** 2026-11-09 (Stage 6) · **Status:** Accepted

**Context:** STAGE 6 §6–§7 require SMS/email/notification templates, internal
announcements, message history, delivery status, communication preferences, scheduled
notifications and centralized notifications over in-app + SMS + email — with provider
abstractions so services can be replaced without rewriting business logic, and no
sensitive information through insecure channels.

**Decision:** `SmsTransport` / `EmailTransport` interfaces with the console transport as
the fail-safe default (provider decision still open — OD-04/OD-05); the active transport
resolves from settings (`communication.sms_mode` / `email_mode`) at send time, so a real
provider plugs into the seam without touching services. Every send writes an
`OutboundMessage` row first (queued/scheduled), then records the outcome (sent/failed +
attempts + provider response) — delivery state is traceable for every message. The
notification center (`dispatchToUser`) resolves the channel matrix per event kind:
user preference row → event override in the configurable defaults → global default, with
**in-app never muted**; email/sms go through the same providers. Internal announcements
fan out to all/department/role audiences as in-app notifications. Scheduled messages stay
`scheduled` until the dispatch runner runs (JobRun-tracked).

**Consequences:** swapping the SMS provider is one transport implementation; the outbox
doubles as the delivery audit trail; notifications survive provider outages as queued/
failed rows. Verified by `stage6_verify.mjs` §6 (fan-out, scheduled-not-dispatched-early,
preferences round-trip, history visibility boundaries).

---

## D-034 — Admin dashboard KPIs are permission-filtered and user-configurable

**Date:** 2026-11-09 (Stage 6) · **Status:** Accepted

**Context:** STAGE 6 §10 requires organization-wide KPIs with configurable dashboard
widgets based on permissions.

**Decision:** a `WIDGET_REGISTRY` declares each widget's key, Persian label, required
permission and layout weight; entitlement = permission-filtered subset (deny-by-default).
Per-user selection lives in `UserDashboardPrefs` and is filtered through entitlement on
BOTH write and read — a user can only choose among widgets they are entitled to, and the
API computes ONLY the selected entitled widgets (each KPI aggregate runs server-side from
live tables, never cached client counters).

**Consequences:** the dashboard cannot leak numbers a role must not see (e.g. finance KPIs
without `ledger.view`); personalization survives re-login. Verified by `stage6_verify.mjs`
§9 (worker 403, entitlement filtering, selection round-trip, KPI payload).
