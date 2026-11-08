# API SPECIFICATION — Design Standards & Endpoint Map

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Conventions are
> binding from the first endpoint (Stage 2). Endpoints are added per stage and marked with
> their stage; the contract here is the single reference for frontend/backend integration.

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

### Auth / Identity (Stage 2)
| Method & path | Permission | Notes |
|---|---|---|
| `POST /api/v1/auth/register` | 🔓 | public account (email+password v1) |
| `POST /api/v1/auth/login` | 🔓 | portal in body: `public` \| `office` |
| `POST /api/v1/auth/logout` | 🔒 session | revokes current session |
| `GET /api/v1/auth/me` | 🔒 session | identity + roles + permissions snapshot |
| `POST /api/v1/auth/password` | 🔒 session | change password (re-hash, revoke other sessions) |
| `GET/POST /api/v1/office/users` · `/roles` | `user.manage` / `role.manage` | admin surfaces |

### Beneficiaries & Cases (Stage 3)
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

### Donations, Campaigns, Sponsorship (Stage 4)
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
