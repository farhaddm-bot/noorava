# TESTING — Noor Ehsan Fatemi Charity Management System

> **Status:** v1.0 (Stage 7). Every number in this document is from an executed run on the
> Stage 7 candidate (2026-11-09). Nothing is reported as passing unless it actually ran.

## 1. Test Inventory

| Suite | Kind | Location | Checks |
|---|---|---|---|
| Unit — Stage 1..7 | `bun test` (bun:test) | `tests/unit/stage{1..7}.test.ts` | 295 tests / 768 assertions |
| Integration — Stage 1 | HTTP end-to-end vs live dev server | `scripts/stage1_verify.mjs` | 51 |
| Integration — Stage 2 | HTTP end-to-end | `scripts/stage2_verify.mjs` | 92 |
| Integration — Stage 3 | HTTP end-to-end | `scripts/stage3_verify.mjs` | 115 |
| Integration — Stage 4 | HTTP end-to-end (incl. parallel-checkout oversell test) | `scripts/stage4_verify.mjs` | 130 |
| Integration — Stage 5 | HTTP end-to-end | `scripts/stage5_verify.mjs` | 127 |
| Integration — Stage 6 | HTTP end-to-end | `scripts/stage6_verify.mjs` | 146 |
| Integration — Stage 7 | HTTP end-to-end + direct DB invariants | `scripts/stage7_verify.mjs` | 78 |
| Static | ESLint (full project) | `bun run lint` | 0 errors / 0 warnings |
| Build | `next build` (standalone) | `bun run build` | ✓ compiled, 203 routes |
| **Total executed checks** | | | **739 integration checks + 295 unit tests** |

## 2. How to Run

```bash
# Unit tests (fast, no server needed)
bun test

# Integration suites — against a dev server with elevated rate limits:
NEC_RL_MUTATING=1200 NEC_RL_READ=1200 bun run dev
node scripts/stage1_verify.mjs   # … repeat for stage2..stage7

# Static + build
bun run lint
bun run build
```

Integration suites are stateless-by-design: every run generates unique fixtures
(`uid`-suffixed codes) and cleans up what it publishes (the stage-7 suite archives its CMS
page; earlier suites follow the same convention). Suites are idempotent across repeated runs
against the same database.

## 3. Coverage by Owner Checklist (STAGE 7)

### 3.1 Identity & Access
- Public/internal auth separation: stage1 (portal mismatch, non-staff office denial) +
  stage7 S-A (cross-portal API rejection).
- Multi-role identities: stage1 §6 (union of permissions, revoke takes effect).
- Role change / revoke takes effect **immediately**: stage7 S-F (grant → next request
  allowed; revoke → next request denied/401 — role changes also revoke sessions).
- Unauthorized API rejected: per-stage deny-by-default checks (worker/auditor/store 403s)
  + stage7 spot checks.
- MFA, lockout, session expiry, user deactivation: stage1 §8–§13.

### 3.2 Beneficiary Workflow
Registration → assessment → case → approval → allocation → disbursement → follow-up →
closure: stage2 (registry, P3 boundaries), stage3 §reconciliation (allocation truth),
stage5 §5 (disbursement SoD + over-payment guard), stage7 S-B (full chain in one flow:
assistance → restricted donation → atomic verify+receipt+allocation → collected delta
asserted → disbursement with S7-I5 allocation-coverage → SoD approval → pay → paidAmount
asserted → follow-up task).

### 3.3 Donation Workflow
Campaign creation → payment → verification → allocation → reconciliation → receipt →
transparency publication: stage3 (end-to-end incl. forged/duplicate callbacks), stage5 §8–§9
(transparency pipeline with SoD + privacy scanner), stage7 S-B (receipt atomically with
verification) + S-H invariants (over-allocation, posting idempotency, ledger balance).

### 3.4 Empowerment & Commerce Workflow
Enrollment → production → product → inventory → publication → order → payment →
fulfillment → revenue share → payout: stage4 end-to-end (incl. parallel checkout, producer
portal isolation, publish SoD), stage7 S-D (CSRF-compliant checkout, idempotent replay,
sandbox settlement, **entitlement ↔ append-only ledger exact consistency**), stage7 S-C
(program-restricted donation → program auto-allocation — the Stage 3→4 link closed).

### 3.5 Finance Workflow
Income/expense → approval → accounting entries → bank reconciliation → reporting → public
transparency: stage5 (approval chains, SoD, reversals, reconciliation, 11 reports,
A = L + E identity), stage7 S-B (disbursement pay posts double-entry; GL readable by
auditor), stage7 S-H (Σdebit = Σcredit for ALL posted transactions).

### 3.6 Security (§2 of STAGE 7)
stage7 S-A: checkout CSRF (missing + wrong token), HSTS/CSP/nosniff/frame headers, health
probe isolation, task-attachment IDOR (cross-task 404 + legitimate download OK), dev token
contract. Static pins in `tests/unit/stage7.test.ts` (27 tests) lock every hardening into
the build (token gate, transactional chains, env-gated query log, throttled sweep, batched
checkout pricing, force-dynamic CMS pages). Full ledger: `docs/SECURITY.md §5`.

### 3.7 Data Integrity (§3)
stage7 S-H direct DB assertions over the whole database:
1. every entitlement ↔ exactly one matching earning ledger row;
2. Σdebit = Σcredit for all posted/reversed transactions;
3. no donation over-allocated (Σ signed allocation rows ≤ amount − refunded);
4. reserved ≤ onHand across all active reservations;
5. posting bridge idempotent (no duplicate (refType, refId, postingKind)).

### 3.8 Performance (§4)
Measured findings + implemented fixes: see DEVELOPMENT_PROGRESS Stage 7 §Performance.
Regression pins for each fix live in the stage-7 unit suite.

### 3.9 UI/UX (§5)
- Persian RTL verified live (browser screenshots): public shop + donate (mobile 390px),
  office admin dashboard (desktop 1440px); RTL arrows, LTR-isolated codes/amounts, Persian
  digit rendering, permission-filtered widgets, fixed `activeSessions` undefined render.
- Global Persian `error.tsx` / `not-found.tsx` boundaries for public, office, account
  portals; stale placeholder content removed (dead homepage scaffold, dev-leak register
  message, stale pending-module cards, dead nav item, sidebar stage footer).
- Checkout money-path inputs labeled (htmlFor/id + autoComplete), quantity buttons
  aria-labeled; settings console no longer spins forever on load failure (error + retry).
- `/account` gained a mobile navigation (previously unreachable sections on phones) and
  role-filtered tiles/links.
- Known remaining polish (documented, non-blocking): native `prompt()/alert()` dialogs in
  ~12 flows, label-association sweep for ~100 office form labels, table overflow wrappers
  for raw (non-shadcn) tables.

## 4. Known Test Gaps (explicit)

- No browser-automated E2E (Playwright) yet — UI flows verified by HTTP suites + manual
  browser passes each stage; Playwright wiring is backlog for hardening Stage 8+.
- Production-mode runtime test for the token gate is code-pinned (unit) + reviewed; a
  staging deploy with `NODE_ENV=production` should re-verify before go-live.
- Load/performance testing is directional (query-batching fixes + indexes), not
  benchmarked against production-scale data volumes.
