# API SPECIFICATION — Design Standards & Endpoint Map

> **Status:** Stage 1 (implemented per owner's STAGE 1 prompt, 2026-11-09). Conventions are
> binding and now enforced by `src/lib/http.ts` (envelope, requestId, rate limiting) and
> `src/lib/auth/guards.ts` (AuthN/AuthZ). Endpoints shipped in Stage 1 are listed in §6.1;
> later stages extend §6 and mark their additions. The contract here is the single reference
> for frontend/backend integration.

## 1. General Conventions

| Aspect | Standard |
|---|---|
| Base path | `/api/v1` (URL versioning; breaking changes → `/api/v2`, v1 deprecated ≥ 1 release) |
| Style | JSON REST over HTTPS; resource nouns, kebab/period-free paths; verbs only for actions (`POST /api/v1/orders/{id}/cancel`) |
| Content type | `application/json; charset=utf-8` (uploads: `multipart/form-data`) |
| Identifiers | opaque string IDs in URLs — **never** national IDs, case numbers of P3 records, or internal codes in public URLs (SPEC §9) |
| Timestamps | ISO-8601 UTC (`2026-11-09T08:30:00Z`); UI converts to Jalali via `lib/jalali` |
| Money | integer Toman fields named `*Toman`; display currency is a client concern (`lib/money`) |
| Language | contract, errors' technical text, codes: English; `userMessage` localized (fa) |
| Correlation | every request gets `X-Request-Id` (generated server-side if absent); echoed in logs & errors |
| Casing | `camelCase` JSON fields; DB columns `snake_case` mapped by Prisma |
| Rate limiting | per-IP + per-session buckets: auth 5/min, mutating 30/min, reads 120/min (429 + `Retry-After`) |

## 2. Authentication & Authorization

- **AuthN:** portal-scoped session cookies — `nec_pub` (public) and `nec_office`
  (internal), `HttpOnly; Secure; SameSite=Lax`, DB-backed with server-side revocation
  (`SESSION` table). Machine clients (future): `Authorization: Bearer` with aud-scoped
  tokens; not enabled in v1.
- **AuthZ:** every route declares its permission(s); a `requirePermission()` wrapper
  resolves the actor's roles/scopes (RBAC_MATRIX §5) and injects an authorized scope
  filter into queries. Two guards per route: `authenticate(portal)` then
  `authorize('family.action', scope)`.
- **Portal isolation:** office endpoints reject public-session cookies and vice versa
  (401 + `error.code = "portal_mismatch"`).
- **CSRF:** double-submit token header `X-CSRF-Token` required on all non-GET requests.

## 3. Envelopes

**Success**

```json
{
  "ok": true,
  "data": { },
  "meta": { "page": 1, "pageSize": 20, "total": 137, "requestId": "req_9f3c…" }
}
```

**Error** (stable machine contract, SPEC §8)

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Amount must be an integer number of Toman >= 10000",
    "userMessage": "مبلغ باید عددی صحیح و حداقل ۱۰,۰۰۰ تومان باشد.",
    "details": [{ "field": "amountToman", "rule": "min", "expected": 10000 }],
    "requestId": "req_9f3c…"
  }
}
```

| HTTP | `error.code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | zod boundary failure (details per field) |
| 400 | `BUSINESS_RULE_VIOLATION` | service invariant (e.g. approval threshold) |
| 401 | `UNAUTHENTICATED` | no/invalid/expired session |
| 401 | `PORTAL_MISMATCH` | session portal does not match route portal |
| 403 | `PERMISSION_DENIED` | authenticated but lacking permission (audit-logged) |
| 404 | `NOT_FOUND` | resource absent **or** not visible in scope (no existence leak) |
| 409 | `CONFLICT` | version mismatch / duplicate business key |
| 409 | `IDEMPOTENT_REPLAY` | same key, different payload (§7) |
| 422 | `IDEMPOTENCY_REQUIRED` | money endpoints called without `Idempotency-Key` |
| 429 | `RATE_LIMITED` | bucket exceeded |
| 500 | `INTERNAL_ERROR` | logged server-side; no internals leaked |

## 4. Validation

- Every endpoint validates input with zod at the boundary; services re-validate business
  invariants (funds ≥ 0, approvals, stock). Persian digits are normalized (`۱۲۳`→`123`)
  before parsing; phone pattern `09xxxxxxxxx` enforced at the boundary.
- Unknown fields are rejected (`strict()` schemas) — no silent ignores.
- File uploads: MIME sniffing + extension allowlist + size caps (docs ≤ 10 MB, images
  ≤ 5 MB); stored outside `public/` (SECURITY §6).

## 5. Pagination, Filtering, Sorting

- **Offset pagination** (admin tables): `?page=1&pageSize=20` (max 100) → `meta.total`.
- **Cursor pagination** (high-volume feeds: ledger, movements, notifications):
  `?cursor=<opaque>&limit=50` → `meta.nextCursor`.
- **Sorting:** `?sort=-createdAt,totalToman` (prefix `-` = desc); whitelisted sort fields
  per endpoint.
- **Filtering:** `?filter[status]=verified&filter[kind]=sadaqah&filter[from]=2026-11-01`
  → translated into Prisma `where` **intersected with the actor's scope** (scope filter
  is never bypassable by query params).
- **Search:** `?q=` normalized Persian full-text (`DATA_MODEL.md` §7) where supported.

## 6. Endpoint Map (initial — grows per stage)

Legend: 🔓 public session optional · 🔒 permission required · stage added.

### 6.1 Shipped — Stage 1 (identity, auth, RBAC, admin)

All verified by `scripts/stage1_verify.mjs` (51 checks).

| Method & path | AuthZ | Notes |
|---|---|---|
| `GET /api/v1/auth/csrf` | — | issues `nec_csrf` double-submit cookie |
| `POST /api/v1/auth/register` | 🔓 + CSRF | public account (DONOR/CUSTOMER/BENEFICIARY kind); returns email-verify token in console transport |
| `POST /api/v1/auth/login` | 🔓 + CSRF | body `{identity, password, portal: public\|office, totp?}`; office requires active StaffMembership; lockout after 5 fails |
| `POST /api/v1/auth/logout` | session + CSRF | revokes current portal session |
| `GET /api/v1/auth/me` | session | identity + roles + effective permissions snapshot |
| `PUT /api/v1/auth/password` | session + CSRF | change password → revokes all other sessions (both portals) |
| `POST /api/v1/auth/password/reset-request` | 🔓 + CSRF | no account enumeration; single-use token |
| `POST /api/v1/auth/password/reset-confirm` | 🔓 + CSRF | token + new password; revokes all sessions |
| `POST /api/v1/auth/email/verify` | 🔓 + CSRF | consumes one-time token |
| `POST /api/v1/auth/mfa/setup` | session + CSRF | returns TOTP secret + otpauth URI |
| `POST /api/v1/auth/mfa/enable` / `disable` | session + CSRF | disable requires password |
| `GET /api/v1/auth/sessions` · `DELETE /{id}` | session + CSRF | device/session visibility + self-revocation |
| `GET /api/v1/auth/login-history` | session | own 50 attempts |
| `GET/PATCH /api/v1/notifications` | session + CSRF | in-app notifications; mark read (ids/all) |
| `GET /api/v1/search` | office session | permission-filtered global search |
| `GET/POST /api/v1/office/users` | `user.view` / `user.manage` + CSRF | list (page/q/status) / create staff user |
| `GET/PATCH /api/v1/office/users/{id}` | `user.view` / `user.manage` + CSRF | detail (effective permissions, sessions, history) / status + department |
| `POST/DELETE /api/v1/office/users/{id}/roles` | `user.manage` + CSRF | assign (scope) / revoke; office-role revoke also kills office sessions |
| `GET /api/v1/office/roles` · `/permissions` | `user.view` | role catalog + permission registry |
| `GET/POST /api/v1/office/invitations` · `POST /{id}/revoke` | `user.manage` + CSRF | one-time invite links, shown once |
| `POST /api/v1/office/invitations/accept` | 🔓 + CSRF | token-gated; creates User+Credential+membership+roles |
| `GET/POST /api/v1/office/departments` | `user.view` / `department.manage` + CSRF | |
| `GET /api/v1/office/audit-logs` | `audit.view` | query + page/sort/filter; denials appear as `access.denied` |
| `GET /api/v1/office/stats` | office session | role-aware dashboard aggregates (real queries) |

Error envelope, CSRF (`X-CSRF-Token` on every non-GET), portal isolation (`PORTAL_MISMATCH`),
request correlation (`X-Request-Id`) and rate limits are live as specified in §1–§3; the
denial audit (`access.denied`) applies to **every** permission check failure, read or write.

### Auth / Identity (Stage 2)
| Method & path | Permission | Notes |
|---|---|---|
| `POST /api/v1/auth/register` | 🔓 | public account (email+password v1) |
| `POST /api/v1/auth/login` | 🔓 | portal in body: `public` \| `office` |
| `POST /api/v1/auth/logout` | 🔒 session | revokes current session |
| `GET /api/v1/auth/me` | 🔒 session | identity + roles + permissions snapshot |
| `POST /api/v1/auth/password` | 🔒 session | change password (re-hash, revoke other sessions) |
| `GET/POST /api/v1/office/users` · `/roles` | `user.manage` / `role.manage` | admin surfaces |

### 6.2 Shipped — Stage 2 (people, households, beneficiaries, cases)

All verified by `scripts/stage2_verify.mjs` (92 checks).

| Method & path | AuthZ | Notes |
|---|---|---|
| `GET/POST /api/v1/office/people` | `person.view` / `person.create` | POST returns 409 + scored duplicate candidates unless `?force=true` |
| `GET/PATCH /api/v1/office/people/{id}` | `person.view` / `person.update` | P3 nationalId gated + `person.sensitive.viewed` audit |
| `POST/DELETE /api/v1/office/people/{id}/tags` · `/relations` · `/relationships` · `/consents` · `/interactions` | `person.update` (+`household.manage` for relationships) | |
| `POST /api/v1/office/people/{id}/merge` | `person.merge` | transactional merge + PersonMergeLog |
| `POST /api/v1/office/people/{id}/documents` · `GET …/{docId}` | `person.update` | private storage, sniffed MIME, attachment streaming |
| `GET /api/v1/office/people/duplicates` | `person.view` | `?personId=` or draft params; configurable rules |
| `GET/POST /api/v1/office/people/update-requests` | `person.view` / `person.update` | review portal requests (`?id=`, decision) |
| `GET/POST /api/v1/office/households` · `GET/PATCH …/{id}` · `POST …/members` · `PATCH/DELETE /households/members/{memberId}` | `household.manage` | duplicate-membership guards |
| `GET/POST /api/v1/office/beneficiaries` | `beneficiary.view` / `beneficiary.create` | scope-filtered, P3 masked |
| `GET/PATCH /api/v1/office/beneficiaries/{id}` | `beneficiary.view` / `beneficiary.update` | detail logs `beneficiary.sensitive.viewed`; version lock |
| `POST /api/v1/office/beneficiaries/{id}/status` | per-transition | lifecycle map §5 RBAC |
| `POST /api/v1/office/beneficiaries/{id}/documents` · `GET …/{docId}` | `beneficiary.document.upload` / `.view` | P3 read audit |
| `GET/POST /api/v1/office/cases` | `case.view` / `case.create` | worker scope = assigned-only |
| `GET/PATCH /api/v1/office/cases/{id}` | `case.view` / `case.update` | detail includes merged timeline |
| `POST /api/v1/office/cases/{id}/status` | per-transition | workflow map; closed needs reason |
| `POST/DELETE /api/v1/office/cases/{id}/assignments` | `case.assign` | notifications to assignee |
| `POST /api/v1/office/cases/{id}/assessments` | `case.assess` | P3 needsSummary |
| `POST /api/v1/office/cases/{id}/approvals` | `case.approve` | SoD + L1/L2 threshold |
| `POST /api/v1/office/cases/{id}/tasks` · `PATCH /office/cases/tasks/{taskId}` | `case.update` | follow-ups |
| `POST /api/v1/office/cases/{id}/assistance` · `POST /office/assistance/{id}` | `assistance.propose` / `assistance.approve` | paid amount recompute |
| `POST /api/v1/office/cases/{id}/interactions` · `/escalate` · `GET …/timeline` | `case.update` / `case.view` | visits, urgent escalation, timeline |
| `GET /api/v1/office/cases/overdue-tasks` | office session | scoped alerts |
| `GET /api/v1/office/protection-reports` | `report.view` | aggregates only |
| `GET /api/v1/public/me/beneficiary` · `/cases` · `/documents` · `POST /documents` · `POST /update-requests` | public session | self-service §10; own scope only |

### Beneficiaries & Cases (Stage 3 legacy plan — superseded by §6.2)
| Method & path | Permission |
|---|---|
| `GET /api/v1/beneficiaries` · `/{id}` | `beneficiary.view` (scope-filtered; masked per §5 RBAC) |
| `POST /api/v1/beneficiaries` | `beneficiary.create` |
| `PATCH /api/v1/beneficiaries/{id}` | `beneficiary.update` |
| `POST /api/v1/beneficiaries/{id}/archive` | `beneficiary.archive` |
| `POST /api/v1/beneficiaries/{id}/documents` | `beneficiary.document.upload` |
| `GET /api/v1/beneficiaries/{id}/documents/{docId}` | `beneficiary.document.view` (authorized stream) |
| `GET/POST /api/v1/cases` · `/{id}` | `case.view` / `case.create` |
| `POST /api/v1/cases/{id}/assign` | `case.assign` |
| `POST /api/v1/cases/{id}/approvals` | `case.approve` |
| `POST /api/v1/cases/{id}/assistance` | `assistance.propose` |
| `POST /api/v1/assistance/{id}/approve` | `assistance.approve` |

### 6.3 Shipped — Stage 3 (donations, payments, campaigns, sponsorship)

All verified by `scripts/stage3_verify.mjs` (115 checks). Public intent/callback endpoints
are session-less by design; portal endpoints are public-portal sessions; office endpoints
carry the listed permission. `Idempotency-Key` header on payment intent replays the
original intent (no duplicate donation).

**Payments (D-018 — the only path to `verified`):**

| Method & path | AuthZ | Notes |
|---|---|---|
| `POST /api/v1/public/donations/intent` 🔓 | none (guest or public session) | validates campaign/case targets; creates Donation(pending)+PaymentTransaction; returns `/pay/{authority}` |
| `GET /api/v1/payments/callback` 🔓 | HMAC signature | gateway→merchant return; idempotent; amount-mismatch & forged signatures audited; 303 → `/donate/result` |
| `POST /api/v1/payments/sandbox/{authority}/complete` 🔓 (sandbox only) | CSRF + sandbox-enabled | documented harness: signs a callback and runs the real verification pipeline |
| `GET /api/v1/public/donations/status/{authority}` 🔓 | none | server-truth polling for the result page |

**Public portal:**

| Method & path | AuthZ | Notes |
|---|---|---|
| `GET /api/v1/public/campaigns` 🔓 | none | active public campaigns + allocation-truth progress + `?supporters=` (anonymous gifts unattributed) |
| `GET /api/v1/public/me/donations` | `donation.own.view` | totals, history, receipts, supported targets (portal-isolated) |
| `GET/POST /api/v1/public/me/recurring` · `GET/PATCH/POST …/{id}/actions` | public session (+`recurring.own.manage`) | create/pause/resume/cancel own plans; charge history |
| `GET /api/v1/public/me/sponsorship` · `GET …/documents/{docId}` | scoped `sponsorship.own.view` | strictly filtered by UserRole sponsor scope |
| `GET/PATCH /api/v1/public/me/notification-preferences` | public session | per-kind×channel matrix |

**Office — donors & donations:**

| Method & path | AuthZ |
|---|---|
| `GET /api/v1/office/donors` · `GET/PATCH /office/donors/{id}` · `POST …/interactions` · `POST/DELETE …/segments` | `donor.view` / `donor.update` / `donor.segment.manage` |
| `GET/POST /api/v1/office/donor-segments` | `donor.view` / `donor.segment.manage` |
| `GET/POST /api/v1/office/donations` · `GET /office/donations/{id}` · `POST …/receipt` | `donation.view` / `donation.create` (office recording = evidence-based, verified at entry) / `donation.receipt.issue` |
| `GET/POST /api/v1/office/refunds` · `POST /office/refunds/{id}/actions` | `donation.refund.propose` / `.approve` (SoD) / `finance.reconciliation.run` (process) |
| `GET/POST /api/v1/office/allocations` · `POST /office/allocations/{id}/reverse` | `donation.allocation.manage` (append-only ledger, D-017) |

**Office — campaigns, recurring, sponsorship:**

| Method & path | AuthZ |
|---|---|
| `GET/POST /api/v1/office/campaigns` · `GET/PATCH …/{id}` · `POST …/{id}/actions` · `POST …/{id}/cover` · `POST/DELETE …/{id}/cases` | `campaign.view/create/update/publish/close` per action (D-019) |
| `GET /api/v1/office/recurring` · `POST …/run` · `POST …/{id}/actions` | `recurring.view` / `recurring.manage` (sandbox-fail-next hook: `payment.gateway.manage`) |
| `GET/POST /api/v1/office/sponsors` · `GET/PATCH …/{id}` · `POST …/representatives` · `DELETE …/representatives/{repId}` | `sponsorship.view` / `sponsorship.manage` (rep invite returns a one-time password-set token once) |
| `POST /api/v1/office/sponsors/{id}/contracts` · `POST /office/sponsor-contracts/{id}/actions` | `sponsorship.manage` (activate SoD ≠ creator) / `installment.manage` (generate-installments) |
| `POST /api/v1/office/sponsor-installments/{id}/actions` | `installment.manage` (pay → verified corporate donation + receipt; idempotent guard) |
| `GET/POST /api/v1/office/sponsors/{id}/documents` · `GET /office/sponsor-documents/{docId}` | `sponsorship.view` / `sponsorship.document.manage` (private storage) |
| `GET /api/v1/office/reports/donations?kind=…` | `report.view` + `donation.view` (period/campaign/case/retention/recurring/corporate/restriction) |
| `GET/POST /api/v1/office/reconciliations` | `finance.reconciliation.run` (report + close batch) |

### Donations, Campaigns, Sponsorship (Stage 4) — superseded by §6.3
| Method & path | Permission |
|---|---|
| `POST /api/v1/donations` 🔒 | `donation.create` (office intake; `Idempotency-Key` required) |
| `POST /api/v1/public/donations` 🔓 | online intent → gateway handoff (mock v1); idempotent |
| `GET /api/v1/donations` | `donation.view` |
| `POST /api/v1/donations/{id}/reconcile` | `donation.reconcile` |
| `POST /api/v1/donations/{id}/allocations` | `donation.allocation.manage` |
| `GET /api/v1/help-requests` · `PATCH /{id}` | `helprequest.view` / `helprequest.manage` |
| `GET/POST /api/v1/campaigns` · `/{id}` | `campaign.*` |
| `GET /api/v1/public/campaigns/{slug}/progress` | 🔓 aggregate only |
| `GET/POST /api/v1/sponsorships` | `sponsorship.*` |

### Livelihood — Programs, Catalog, Inventory, Production (Stages 5)
| Method & path | Permission |
|---|---|
| `GET/POST /api/v1/programs` · enrollments | `program.*` / `enrollment.manage` |
| `GET/POST /api/v1/products` · `/{id}` | `product.view` / `product.create|update` |
| `POST /api/v1/products/{id}/publish` | `product.publish` |
| `GET /api/v1/public/products` | 🔓 published only, P0 fields |
| `GET/POST /api/v1/inventory/items` · `/movements` | `inventory.view` / `inventory.*` (movement kinds checked individually) |
| `POST /api/v1/inventory/stocktakes` | `stocktake.run` |
| `GET/POST /api/v1/production/batches` | `production.*` |

### Orders, Payments, Fulfillment (Stage 6)
| Method & path | Permission |
|---|---|
| `GET/POST /api/v1/cart/items` | public session |
| `POST /api/v1/orders` | public session (`Idempotency-Key` required) |
| `POST /api/v1/orders/{id}/pay` | public session → gateway handoff |
| `POST /api/v1/payments/callback` | gateway-signed (mock v1); server-side verify only |
| `GET /api/v1/office/orders` · `PATCH /{id}/status` | `order.view` / `order.manage` |
| `POST /api/v1/orders/{id}/refund-request` | `order.manage` (needs `order.refund.approve` to confirm) |
| `POST /api/v1/shipments` · `PATCH /{id}` | `shipment.manage` |
| `POST /api/v1/returns` | `return.manage` |

### Org, Communication, Content, Reports, Audit (Stages 8–10)
| Method & path | Permission |
|---|---|
| `GET/POST /api/v1/org/departments` · `/employees` | `org.*` / `employee.*` |
| `GET /api/v1/notifications` · `POST /{id}/read` | session owner |
| `GET/POST /api/v1/contact-messages` | `contactmessage.*` |
| `GET/POST /api/v1/content/pages` · `/faq` · `/announcements` | `content.*` |
| `GET /api/v1/reports/{code}` · `POST /{code}/export` | `report.view` / `report.export` |
| `POST /api/v1/transparency/snapshots` | `transparency.publish` |
| `GET /api/v1/audit-logs` | `audit.view` (scope-masked) |

## 7. Idempotency Contract

- Required header on all money/stock-mutating POSTs: `Idempotency-Key: <uuid>` (client
  generates, retries reuse it).
- Server stores the key with request hash + response snapshot (`PaymentTransaction`,
  `Donation`, `Order`, `InventoryMovement.idempotencyKey`).
- Same key + same payload → replay stored response (HTTP 200, `meta.idempotentReplay=true`).
- Same key + different payload → `409 IDEMPOTENT_REPLAY`.
- Keys kept ≥ 72 h; cleanup job afterwards.

## 8. Examples

**Create office donation**

```http
POST /api/v1/donations
Cookie: nec_office=…
X-CSRF-Token: …
Idempotency-Key: 0d9c4a1e-…
Content-Type: application/json

{ "donorId": "usr_01H…", "kind": "sadaqah", "amountToman": 500000,
  "channel": "office", "allocation": { "targetType": "general_fund" } }
```

→ `201` with `data.receiptNo = "R-1405-000123"`, `data.status = "verified"`, and the
ledger posting executed in the same service transaction.

**List beneficiaries (scoped + masked)**

```http
GET /api/v1/beneficiaries?filter[status]=active&sort=-createdAt&page=2
```

→ rows only within the actor's scope; P3 fields (`nationalId`, medical notes) absent for
roles without unmask; `meta.total` counts within scope.

**Error example**

```json
{ "ok": false,
  "error": { "code": "PERMISSION_DENIED",
             "message": "Missing permission donation.reconcile",
             "userMessage": "شما دسترسی لازم برای این عملیات را ندارید.",
             "requestId": "req_77b2…" } }
```

## 9. Documentation & Change Control

- zod schemas are the source of truth; OpenAPI is generated from them in Stage 2 and
  published at `/api/docs` (office-authenticated only).
- Any contract change requires: schema diff + this file updated + frontend integration
  test updated — same PR, no undocumented endpoints (SPEC §12).

### 6.4 Shipped — Stage 4 (empowerment, production, commerce, inventory, revenue share)

Conventions unchanged (§2–§5): envelopes, `assertCsrf` on every mutation, portal-scoped
auth, deny-by-default permissions with `access.denied` auditing, pagination
`?page&pageSize`, zod-strict bodies with Persian-digit normalization. Subject-aware
payments (D-020): `/api/v1/public/payments/status/{authority}` returns donation OR order
truth. Checkout honors `X-Idempotency-Key` (§7).

**Public storefront (`/shop` app pages + APIs):**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/shop/products` | guest | published only; `q,category,kind,minPrice,maxPrice,sort,page,pageSize`; availability + soldCount |
| GET | `/api/v1/shop/products/{slug}` | guest | detail: images, specs, bulk tiers, producer attribution, stock |
| GET | `/api/v1/shop/categories` · `/api/v1/shop/shipping-methods` | guest | active only |
| POST | `/api/v1/shop/checkout` | guest/public | prices & shipping computed server-side; reserves stock; creates `SO-…` order + payment intent → `/pay/{authority}` |
| GET | `/api/v1/shop/track?orderNo&phone` | guest | privacy-preserving guest tracking (both must match) |
| GET | `/api/v1/public/me/orders` · `/{id}` | `order.own.view` | own orders only (ownership enforced → 404) |
| POST | `/api/v1/public/me/orders/{id}/returns` | `order.own.view` | customer files return on own delivered order |

**Producer portal (scope = `UserRole(PRODUCER, scopeType="producer", scopeId)`):**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/public/me/producer` | `producer.own.view` | tasks/products/earnings/payouts/ledger + balances — strictly own records |
| POST | `/api/v1/public/me/producer/tasks/{id}/actions` | `producer.own.task.manage` | start · progress · submit (own tasks only; foreign tasks → business error) |

**Office — empowerment:**

| Method | Path | Permission |
|---|---|---|
| GET/POST | `/api/v1/office/programs` | `program.view` / `program.manage` |
| GET/PATCH | `/api/v1/office/programs/{id}` | `program.view` / `program.manage` |
| POST | `/api/v1/office/programs/{id}/actions` | `program.manage` (lifecycle map) |
| POST | `/api/v1/office/programs/{id}/enrollments` | `enrollment.manage` (dup → 409; capacity guard) |
| GET/PATCH | `/api/v1/office/enrollments/{id}` | `program.view` / `enrollment.manage` |
| POST | `…/enrollments/{id}/attendance` · `/skills` · `/assessments` · `/follow-ups` | `enrollment.manage` / `outcome.record` |
| POST | `…/enrollments/{id}/certificate` | `certificate.issue` (completion-gated, one per enrollment) |
| POST | `/api/v1/office/follow-ups/{id}` | `enrollment.manage` (mark done) |

**Office — production:**

| Method | Path | Permission |
|---|---|---|
| GET/POST | `/api/v1/office/production/workshops` | `production.view` / `production.manage` |
| GET/POST | `/api/v1/office/production/work-orders` | `production.view` / `production.manage` |
| GET | `/api/v1/office/production/work-orders/{id}` | `production.view` |
| POST | `…/{id}/actions` | `production.manage` (lifecycle incl. quality_hold) |
| POST | `…/{id}/materials` | `inventory.issue` (consumption via inventory engine) |
| POST | `…/{id}/finished-goods` | `inventory.receipt` (production_output movement + moving-average cost) |
| GET/POST | `/api/v1/office/production/tasks` | `production.view` / `production.manage` |
| POST | `/api/v1/office/production/tasks/{id}/actions` | `production.manage` (approve/reject/cancel) |
| POST | `/api/v1/office/production/inspections` | `production.manage` |
| GET | `/api/v1/office/production/overview` | `production.view` |

**Office — catalog & inventory:**

| Method | Path | Permission |
|---|---|---|
| GET/POST | `/api/v1/office/products` · GET/PATCH `/…/{id}` | `product.view` / `product.create` / `product.update` |
| POST | `/api/v1/office/products/{id}/publish` · `/archive` | `product.publish` (SoD: last editor barred) · `product.archive` |
| POST | `/api/v1/office/products/{id}/images` | `product.update` (multipart, magic-byte sniffed, 2 MB) |
| GET/POST | `/api/v1/office/product-categories` (+PATCH `{id}`) | `product.view` / `category.manage` |
| GET | `/api/v1/office/inventory/balances` (`q,warehouseId,low=1`) · `/movements` · `/valuation` | `inventory.view` |
| POST | `/api/v1/office/inventory/operations` | per type: `inventory.receipt` / `inventory.issue` / `inventory.adjust` / `inventory.transfer` |
| GET/POST | `/api/v1/office/inventory/warehouses` | `inventory.view` |

**Office — orders, shipping, returns:**

| Method | Path | Permission |
|---|---|---|
| GET | `/api/v1/office/orders` · `/{id}` | `order.view` |
| POST | `/api/v1/office/orders/{id}/actions` | `order.manage` (or `order.cancel` for cancellation) |
| GET/POST | `/api/v1/office/shipments` (+ `/{id}/actions`) | `shipment.view` / `shipment.manage` |
| GET | `/api/v1/office/returns` | `return.manage` |
| POST | `/api/v1/office/returns/{id}/actions` | `return.manage` (approve/reject/receive/refund) |
| GET | `/api/v1/office/store/dashboard` | `store.dashboard.view` |

**Office — producers & revenue share:**

| Method | Path | Permission |
|---|---|---|
| GET/POST | `/api/v1/office/producers` (+GET/PATCH `/{id}`) | `producer.view` / `producer.manage` |
| POST/DELETE | `/api/v1/office/producers/{id}/portal` | `producer.manage` (enable returns the one-time password-set token ONCE) |
| GET/POST | `/api/v1/office/revenue/policies` | `revenue_policy.view` / `revenue_policy.manage` (versioned) |
| GET | `/api/v1/office/revenue/entitlements` | `revenue_policy.view` |
| POST | `/api/v1/office/revenue/entitlements/{id}/actions` | `producer.entitlement.approve` (pending→approved→payable; blocked by open returns) |
| GET/POST | `/api/v1/office/revenue/payouts` (+ `/{id}/actions`) | `revenue_policy.view`; create `producer.payout.create`; approve/pay `producer.payout.approve` (creator ≠ approver) |

**Error codes:** unchanged (§5) — plus `BUSINESS_RULE_VIOLATION` for workflow-map
rejections (order/program/work-order/task transitions, over-issue stock, over-allocation,
payout SoD) and `CONFLICT` for duplicates (enrollment, slug/sku, category).

### 6.5 Shipped — Stage 5 (finance, accounting, transparency, auditor)

Conventions unchanged (§2–§5). All money is integer Toman minor units (`amountToman`);
posting is idempotent per `(refType, refId, postingKind)` (D-025); workflow-map and
guard rejections surface as `BUSINESS_RULE_VIOLATION`, period overlap as `CONFLICT`.
All verified by `scripts/stage5_verify.mjs` (126 checks).

**Public transparency:**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/public/transparency` | guest | published snapshot payload only (aggregate; re-scanned for privacy on every read); `{published, snapshotNo, titleFa, period, data}` — never internal tables (D-029) |
| GET | `/transparency` (page) | guest | public report page rendering the same snapshot |

**Office — ledger & chart of accounts:**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/office/finance/accounts` | `ledger.view` | full CoA tree with ledger balances |
| POST/PATCH | `/api/v1/office/finance/accounts(/:id)` | `finance.account.manage` | create/archive nodes; duplicate code → 409; posting to non-leaf refused |
| GET | `/api/v1/office/finance/periods` | `ledger.view` | period list |
| POST | `/api/v1/office/finance/periods` | `finance.period.manage` | overlap → 409 |
| POST | `/api/v1/office/finance/periods/{id}/close` | `finance.period.manage` | validation gate; re-close → 400; posting into closed period refused |

**Office — transactions, approvals, reversals, sync:**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/office/finance/transactions` | `ledger.view` | `q,kind,status,from,to,page,pageSize`; entries include account codes |
| GET | `/api/v1/office/finance/transactions/{id}` | `ledger.view` | detail: entries (with classification), approvals, events, documents, reversal links |
| POST | `/api/v1/office/finance/transactions` | `finance.transaction.create` | double-entry lines; `autoSubmit` opts into the approval chain; closed-period date → rejected |
| POST | `/api/v1/office/finance/transactions/{id}/submit` · `…/{id}/act` (approve\|reject) · `…/{id}/reverse` | `finance.transaction.create` / `.approve` / `.reverse` | SoD: creator cannot approve; no double-signing; sensitive kinds ≥ 2 approvers (D-026); reversal posts a balanced mirror txn |
| POST | `/api/v1/office/finance/sync` | `finance.sync.run` | idempotent posting back-fill (donation income/refunds, order revenue, producer accrual/payout, disbursements) — CEO deliberately denied |
| GET/POST | `/api/v1/office/finance/transactions/{id}/documents` | `ledger.view` / `finance.transaction.create` | supporting documents (private storage, checksummed) |

**Office — support disbursements:**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/finance/disbursements` | `ledger.view` / `finance.disbursement.create` | installments + payee + method; **Σ(pending+approved+paid) ≤ approved balance enforced transactionally** (D-027) |
| GET | `/api/v1/office/finance/disbursements/{id}` | `ledger.view` | headroom: approved / paid / remaining |
| POST | `/api/v1/office/finance/disbursements/{id}` (body action: approve\|pay\|cancel; GET `…/{id}/headroom`) | `finance.disbursement.approve` / `.pay` | creator ≠ approver ≠ payer; pay posts the ledger txn + case paid-amount update |

**Office — bank reconciliation:**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/finance/banks` (+ PATCH `/{id}`) | `ledger.view` / `finance.bank.manage` | bank accounts with book balance; masked numbers only |
| POST | `/api/v1/office/finance/banks/{id}/import` | `finance.bank.manage` | CSV statement import; checksum dedupe → 409 on replay |
| GET | `/api/v1/office/finance/banks/{id}/lines` | `ledger.view` | statement lines + suggested match candidates (amount/date window/reference/bank id) |
| POST | `/api/v1/office/finance/banks/lines/{id}` (body action: match\|unmatch\|ignore) | `finance.bank.reconcile` | manual-first with audit trail; re-match refused until unmatch; ignore requires note; **unmatched ≠ invalid** (D-028) |

**Office — reports & dashboard:**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/office/finance/dashboard` | `ledger.view` | 10 mandated metrics + accounting balance vs available cash vs restricted funds |
| GET | `/api/v1/office/finance/reports?kind=…` | `finance.report.view` | 11 kinds: income_statement, balance_sheet (A=L+E), cash_flow, donations, campaigns, expenses, case_disbursements, producer_payouts, bank_reconciliation, general_ledger, period_comparison; date/category filters |
| GET | `/api/v1/office/finance/reports?kind=…&format=csv` | `finance.report.export` | CSV export (auditors included) |

**Office — transparency console & auditor portal:**

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/transparency` | `transparency.manage` | snapshot list / create+build+validate+review (SoD per gate) |
| POST | `/api/v1/office/transparency/{id}` (action: build/validate/review/approve/publish/archive) | `transparency.manage`; approve = CEO role; publish = `transparency.publish` | one-way pipeline; publisher ≠ approver ≠ creator; publishing archives the previous publication (D-029) |
| GET | `/api/v1/office/audit-fin` | `finance.audit.view` | read-only overview (transactions, disbursements, statement lines, snapshots) |
| GET/POST | `/api/v1/office/audit-findings` (+ PATCH `/{id}`) | `audit.finding.manage` / finance respond-resolve | auditor records → finance acknowledges/resolves → auditor closes (`AFD-1405-##`) |

---

## §6.6 Stage 6 endpoints (Organization, HR, Tasks, Calendar, CMS, Communication, Monitoring, Admin)

All office endpoints authenticate via office session + `requirePermissionApi` (deny-by-default),
CSRF on mutations, standard envelopes/pagination. Public endpoints unauthenticated.

### Organization (§1)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/org/locations` | org.view / org.location.manage | single primary enforced |
| GET/POST | `/api/v1/office/org/teams` | org.view / org.team.manage | dept+location links |
| GET/POST | `/api/v1/office/org/positions` | org.view / org.position.manage | level lookup |
| GET | `/api/v1/office/org/policies` | org.view (`all=1` needs org.policy.manage) | versions newest-first |
| POST | `/api/v1/office/org/policies` | org.policy.manage | appends version, retires previous |
| PATCH | `/api/v1/office/org/policies/{id}` | org.policy.manage | draft/active/retired |
| GET | `/api/v1/office/org/chart` | org.view | depts+teams+positions+reporting lines |

### HR / Employees (§2)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/hr/employees` | employee.view / employee.manage | salary stripped on list |
| GET/PATCH | `/api/v1/office/hr/employees/{id}` | employee.view / employee.manage | P3 salary only with `employee.salary.view` (audit `employee.salary.viewed`); optimistic-lock `version` |
| POST/DELETE | `/api/v1/office/hr/employees/{id}/skills[/{skillId}]` | employee.skill.manage | upsert by (employee, skill) |
| POST | `/api/v1/office/hr/employees/{id}/history` | employment.history.manage | append-only; salary values never written |
| GET/POST | `/api/v1/office/hr/trainings` | employee.view / employee.training.manage | capacity + duplicate guards |
| POST | `/api/v1/office/hr/trainings/{id}/enroll` | employee.training.manage | 409 duplicate, capacity |
| PATCH | `/api/v1/office/hr/trainings/{id}/participants/{pid}` | employee.training.manage | attended/completed/absent |

### Tasks & workflow (§3)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/tasks` | task.view / task.create | filters: mine, overdue, status, priority; assignee notification |
| GET | `/api/v1/office/tasks/{id}` | task.view | comments+attachments+reminders |
| POST | `.../{id}/transition` | task.view | creator/assignee/escalation-target/`task.close`; `TASK_FLOW` map |
| POST | `.../{id}/reassign` | task.create | notifies new assignee |
| POST | `.../{id}/priority` | task.view | same actor rule as transition |
| POST | `.../{id}/comments` | task.view | notifies creator+assignee (not self) |
| POST | `.../{id}/reminders` | task.view | reminder runner delivers |
| POST | `/api/v1/office/tasks/runners` | monitor.job.run | task_escalation / task_reminders (JobRun) |

### Calendar (§4)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/calendar/events` | calendar.view / calendar.manage | kinds: meeting/appointment/beneficiary_visit/follow_up/campaign/production/reminder/internal; recurrence daily/weekly/monthly (≤90 occurrences) |
| POST | `/api/v1/office/calendar/events/{id}/status` | calendar.manage | planned/confirmed/done/cancelled |
| POST | `/api/v1/office/calendar/invite-response` | calendar.view | own RSVP only |

### CMS (§5)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/cms/pages` | content.view / content.create | kinds page/article/news/success_story |
| GET/PATCH | `/api/v1/office/cms/pages/{id}` | content.view / content.update | edit resets published→draft |
| POST | `/api/v1/office/cms/pages/{id}/transition` | per target status | SoD: author/last-editor cannot approve/publish; scheduled accepts `scheduledPublishAt` |
| POST | `/api/v1/office/cms/sweep` | content.review | publishes due scheduled pages (JobRun) |
| GET/POST/DELETE | `/api/v1/office/cms/faqs` | content.view / faq.manage | |
| GET/POST | `/api/v1/office/cms/banners` | content.view / content.banner.manage | |
| GET/POST | `/api/v1/office/cms/testimonials` | content.view / content.testimonial.manage | approve/publish/reject |
| GET/POST/DELETE | `/api/v1/office/cms/menus` | content.view / content.menu.manage | items per menu |

### Documents & media (Stage 6)
| Method | Path | Permission | Notes |
|---|---|---|---|
| POST/GET | `/api/v1/office/hr/employees/{id}/documents` | employee.manage / employee.document.view | multipart; private storage scope `employees`; kinds contract/degree/id/evaluation/other |
| GET | `/api/v1/office/hr/employees/{id}/documents/{docId}` | employee.document.view | streaming; **every read audited** (P3) |
| POST | `/api/v1/office/tasks/{id}/attachments` | task.view + actor rule | private storage scope `tasks` |
| GET | `/api/v1/office/tasks/{id}/attachments/{attId}` | task.view | streaming |
| GET/POST | `/api/v1/office/cms/media` | content.view / content.media.manage | magic-byte sniffed images → public `/uploads/media` + `MediaAsset` registry |

### Communication & notifications (§6–§7)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/office/communication/templates` | notification.template.manage | dotted codes, variable extraction |
| GET/POST | `/api/v1/office/communication/announcements` | announcement.manage | publishNow fans out |
| POST | `.../announcements/{id}/publish` · `/archive` | announcement.manage | audience all/department/role |
| GET | `/api/v1/office/communication/messages` | message.history.view | channel/status/kind filters |
| GET/PUT | `/api/v1/office/communication/preferences` | authenticated | per-user matrix (in_app pinned true) |
| POST | `/api/v1/office/communication/send` | notification.send | direct/scheduled via provider seam |
| GET | `/api/v1/office/notifications` | authenticated | prioritized in-app list |
| POST | `/api/v1/office/notifications/read` | authenticated | ids or all |

### Settings, monitoring, admin dashboard (§8–§10)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/PUT | `/api/v1/office/settings` | system.settings.manage | registry-grouped; **secrets masked on every read** (D-032); non-editable keys rejected |
| GET | `/api/v1/office/monitoring` | system.health.view | security window, integrations, system, backups, JobRuns |
| POST | `/api/v1/office/monitoring/jobs` | monitor.job.run | all 7 runners (JobRun-tracked) |
| GET/POST | `/api/v1/office/monitoring/backups` | system.health.view / backup.record | ops-recorded backup log |
| GET | `/api/v1/office/admin/dashboard` | admin.dashboard.view | entitlement-filtered widgets + KPIs |
| PUT | `/api/v1/office/admin/widgets` | admin.dashboard.view | selection filtered to entitlement |

### Public CMS (unauthenticated, published-only — D-031)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/public/content` | published articles/news/stories + active faqs/banners/menu/testimonials |
| GET | `/api/v1/public/content/{slug}` | published detail; drafts/archived → 404 |

## Stage 7 API changes

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/health` | public (probe) | ops health: `{status:"ok"\|"degraded", database, latencyMs}`; `?deep=1` pings SQLite (503 on failure); `no-store`; returns no internals |
| POST | `/api/v1/office/donations` | office | `type` now accepts `"program"` (+ required `programId`); restriction becomes `program`; verification auto-allocates to the program |
| POST | `/api/v1/office/finance/disbursements` | finance | create response gains `allocationCoverage: { collectedToman, committedAfterToman, covered }` (non-blocking warning; shortfalls audited as `finance.disbursement.allocation_shortfall`) |
| POST | `/api/v1/shop/checkout` | public | now ENFORCES CSRF (`X-CSRF-Token` + cookie) like every mutating route — clients must bootstrap the token first (all app clients already do via `apiFetch`) |
| GET | `/api/v1/office/tasks/{taskId}/attachments/{attachmentId}` | office | `{taskId}` is now validated against the attachment — mismatched ids → 404 (was ignored) |
| GET | `/articles`, `/articles/{slug}`, `/p/{slug}`, `/faq` | public pages | `force-dynamic` — published CMS content appears immediately (no build-cache staleness) |

Security-response change (breaking for dev tooling only): `/api/v1/auth/password/reset-request`
and `/api/v1/auth/register` return tokens **only outside production**; in production the token
is delivered through the communication center (D-033 seam) and the response field is `undefined`.
