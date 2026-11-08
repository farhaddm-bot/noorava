# RBAC MATRIX — Roles & Permissions (initial complete registry)

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Binding baseline;
> new permissions added per stage must be appended here in the same stage (SPEC §6).
> Enforcement model: **deny by default** — a route/API/service is accessible only when the
> actor's role set carries the exact permission code; navigation visibility is cosmetic
> only (SPEC §4). Seeding: permissions and role mappings are inserted by the Stage 2
> migration (`DATA_MODEL.md` §8) and are data, not code.

## 1. Principles

1. **Server-side enforcement everywhere.** Every page, API route, and mutating service
   call re-checks permission; nothing is protected by hidden menus.
2. **Separation of duties (SoD).** Creator ≠ approver on money and aid flows (§6).
3. **Scoping.** `UserRole.scopeType` = `global` or `department` (+`scopeId`); also
   record-level scopes: *own records* (a donor sees own donations), *assigned cases*
   (a social worker sees assigned files). Matrix legend: `●` full · `◐` scoped
   (own/department/assigned as defined in §5) · `○` read-only · `—` none.
4. **Auditor is read-only.** No mutating permission is ever granted to `AUDITOR`.
5. **Audit immutability.** Nobody — including `SUPER_ADMIN` — can edit or delete
   `AuditLog` rows; `audit.view` only queries.
6. **Revocation is immediate:** role removal ends validity on the actor's next request;
   critical removals also revoke active office sessions.

## 2. Role Catalog

### Internal roles (office portal — `/office`)

| Code | Persian | Description |
|---|---|---|
| `SUPER_ADMIN` | مدیر ارشد سیستم | Platform owner-role; manages users, roles, settings. Not a business operator. |
| `CEO` | مدیرعامل | Highest business authority; final approvals, global read. |
| `DEPT_MANAGER` | مدیر بخش | Runs one department (welfare, finance ops, store, …); scoped approvals. |
| `SOCIAL_WORKER` | مددکار اجتماعی | Case work: intake, assessment, assistance proposals (uses همراه نور terminology in UI). |
| `FIN_OFFICER` | مسئول مالی | Records/verifies money, reconciliations, expense creation, receipts. |
| `STORE_MANAGER` | مدیر فروشگاه | Catalog, orders, shipments, store operations. |
| `INV_OFFICER` | مسئول انبار | Warehouses, movements, stocktakes, production support. |
| `AUDITOR` | بازرس | Global read-only + audit queries; oversight & compliance. |
| `PR_EDITOR` | مسئول روابط عمومی | Content, announcements, campaigns copy, review moderation, contact inbox. |
| `HR_OFFICER` | مسئول منابع انسانی | Departments, positions, employees, employment history. |

### Public roles (public portal — `/login`, `/account`)

| Code | Persian | Description |
|---|---|---|
| `GUEST` | بازدیدکننده | Unauthenticated visitor. |
| `DONOR` | خیر | Registered donor account (individual). |
| `CUSTOMER` | مشتری | Shop customer (may coincide with DONOR on one identity). |
| `BENEFICIARY_PORTAL` | همراه نور | Beneficiary self-service account (own case status, assistance schedule). |
| `SPONSOR_REP` | نماینده حامی سازمانی | Representative of a CorporateSponsor; sees own organization's sponsorships. |

Roles attach to `User`; public roles and internal roles never share a session boundary.
An internal employee may also hold public roles (e.g. buys from the shop) but in a
separate public session.

## 3. Permission Registry & Matrix (internal roles)

Legend: `●` full · `◐` scoped (see §5) · `○` read-only · `—` none.

### 3.1 Identity & Access

| Permission | SADMIN | CEO | HR | AUDITOR |
|---|---|---|---|---|
| `user.manage` | ● | — | — | — |
| `user.view` | ● | ○ | ○ | ○ |
| `staff.membership.manage` | ● | ○ | ● | — |
| `role.manage` | ● | — | — | — |
| `session.revoke` | ● | ◐ own dept staff | — | — |
| `audit.view` | ● | ○ | — | ● |
| `audit.export` | — | — | — | ● |
| `system.settings.manage` | ● | — | — | — |
| `featureflag.manage` | ● | — | — | — |
| `lookup.manage` | ● | — | ○ | — |

### 3.2 Beneficiaries (همراهان نور)

| Permission | SADMIN | CEO | DEPT_MGR | SOCIAL_WORKER | AUDITOR |
|---|---|---|---|---|---|
| `beneficiary.view` | ● | ○ | ◐ dept | ◐ assigned/dept | ○ masked |
| `beneficiary.create` | ● | — | ● | ● | — |
| `beneficiary.update` | ● | — | ● | ◐ own/dept | — |
| `beneficiary.archive` | ● | ● | ● | — | — |
| `beneficiary.approve` | ● | ● | ● | — | — |
| `beneficiary.document.view` | ● | — | ◐ dept | ◐ assigned/dept | ○ masked |
| `beneficiary.document.upload` | ● | — | ◐ dept | ◐ assigned/dept | — |

`AUDITOR` sees P3 fields **masked** by default; unmasking is a logged, justified action
(`SECURITY_ARCHITECTURE.md` §5).

### 3.3 Support Cases

| Permission | SADMIN | CEO | DEPT_MGR | SOCIAL_WORKER | FIN_OFFICER | AUDITOR |
|---|---|---|---|---|---|---|
| `case.view` | ● | ○ | ◐ dept | ◐ assigned/dept | ○ | ○ |
| `case.create` | ● | — | ● | ● | — | — |
| `case.assign` | ● | — | ● | — | — | — |
| `case.approve` | ● | ● | ● L1 | — | — | — |
| `case.close` | ● | ● | ● | — | — | — |
| `assistance.propose` | ● | — | — | ● | — | — |
| `assistance.approve` | ● | ● | ● | — | — | — |
| `case.export` | ● | ● | ◐ dept | — | — | ● |

CEO = second approval level for high-value assistance (threshold in settings).

### 3.4 Donations & Help Requests

| Permission | SADMIN | CEO | FIN_OFFICER | DEPT_MGR | SOCIAL_WORKER | AUDITOR |
|---|---|---|---|---|---|---|
| `donation.view` | ● | ○ | ● | ○ | — | ○ |
| `donation.create` *(office receipt of cash/transfer)* | ● | — | ● | — | — | — |
| `donation.reconcile` | ● | — | ● | — | — | — |
| `donation.allocation.manage` | ● | — | ● | — | — | — |
| `donation.receipt.issue` | ● | — | ● | — | — | — |
| `donation.export` | ● | ● | ● | — | — | ● |
| `helprequest.view` | ● | ○ | — | ◐ dept | ◐ assigned | — |
| `helprequest.manage` | ● | — | — | ● | ◐ assigned | — |

### 3.5 Campaigns & Sponsorship

| Permission | SADMIN | CEO | PR_EDITOR | FIN_OFFICER | AUDITOR |
|---|---|---|---|---|---|
| `campaign.view` | ● | ○ | ● | ○ | ○ |
| `campaign.create` | ● | ● | ● | — | — |
| `campaign.update` | ● | ● | ● | — | — |
| `campaign.publish` | ● | ● | — | — | — |
| `campaign.close` | ● | ● | — | — | — |
| `sponsorship.view` | ● | ○ | ○ | ● | ○ |
| `sponsorship.manage` | ● | ● | — | ● | — |
| `installment.manage` | ● | — | — | ● | — |

### 3.6 Empowerment Programs

| Permission | SADMIN | CEO | DEPT_MGR | SOCIAL_WORKER | AUDITOR |
|---|---|---|---|---|---|
| `program.view` | ● | ○ | ◐ dept | ◐ assigned | ○ |
| `program.manage` | ● | ● | ● | — | — |
| `enrollment.manage` | ● | — | ● | ● | — |
| `outcome.record` | ● | — | ● | ● | — |

### 3.7 Catalog & Producers

| Permission | SADMIN | CEO | STORE_MGR | INV_OFFICER | AUDITOR |
|---|---|---|---|---|---|
| `product.view` | ● | ○ | ● | ○ | ○ |
| `product.create` | ● | — | ● | — | — |
| `product.update` | ● | — | ● | — | — |
| `product.archive` | ● | ● | ● | — | — |
| `product.publish` | ● | ● | — | — | — |
| `category.manage` | ● | — | ● | — | — |
| `producer.view` | ● | ○ | ● | ○ | ○ |
| `producer.manage` | ● | ● | ● | — | — |

SoD: STORE_MGR creates/updates; only CEO/DEPT-level `product.publish` puts items live.

### 3.8 Production & Inventory

| Permission | SADMIN | STORE_MGR | INV_OFFICER | AUDITOR |
|---|---|---|---|---|
| `production.view` | ● | ○ | ● | ○ |
| `production.manage` | ● | ● | ● | — |
| `inventory.view` | ● | ○ | ● | ○ |
| `inventory.receipt` | ● | — | ● | — |
| `inventory.issue` | ● | ● | ● | — |
| `inventory.adjust` | ● | ● | ● | — |
| `inventory.transfer` | ● | — | ● | — |
| `stocktake.run` | ● | ● | ● | — |

### 3.9 Orders, Fulfillment & Returns

| Permission | SADMIN | CEO | STORE_MGR | INV_OFFICER | FIN_OFFICER | AUDITOR |
|---|---|---|---|---|---|---|
| `order.view` | ● | ○ | ● | ○ | ○ | ○ |
| `order.manage` | ● | — | ● | — | — | — |
| `order.cancel` | ● | ● | ● | — | — | — |
| `order.refund.approve` | ● | ● | — | — | ● | — |
| `shipment.view` | ● | ○ | ● | ○ | — | ○ |
| `shipment.manage` | ● | — | ● | ● | — | — |
| `return.manage` | ● | ● | ● | — | — | — |

### 3.10 Finance & Accounting

| Permission | SADMIN | CEO | FIN_OFFICER | DEPT_MGR | AUDITOR |
|---|---|---|---|---|---|
| `ledger.view` | ○ | ○ | ● | — | ○ |
| `finance.transaction.create` | — | — | ● | — | — |
| `finance.transaction.approve` | — | ● | — | — | — |
| `expense.create` | — | — | ● | ◐ dept | — |
| `expense.approve` | — | ● | — | — | — |
| `expense.pay` | — | — | ● | — | — |
| `finance.reconciliation.run` | — | — | ● | — | — |
| `finance.report.view` | ○ | ● | ● | ◐ dept | ○ |
| `finance.report.export` | — | ● | ● | — | ● |
| `payment.gateway.manage` | ● | — | — | — | — |

SoD: `FIN_OFFICER` creates, only `CEO` approves transactions; `expense.pay` requires a
prior `expense.approve` row.

### 3.11 Reporting & Transparency

| Permission | SADMIN | CEO | all managers | AUDITOR |
|---|---|---|---|---|
| `report.view` | ● | ● | ◐ own domain | ● |
| `report.export` | ● | ● | ◐ own domain | ● |
| `transparency.publish` | — | ● | — | — |

### 3.12 Organization & HR

| Permission | SADMIN | CEO | HR_OFFICER | AUDITOR |
|---|---|---|---|---|
| `org.view` | ● | ● | ● | ○ |
| `department.manage` | ● | ● | ● | — |
| `employee.view` | ● | ● | ● | ○ masked salary-adjacent |
| `employee.manage` | ● | — | ● | — |
| `employment.history.manage` | ● | — | ● | — |

### 3.13 Communication, Content & PR

| Permission | SADMIN | CEO | PR_EDITOR | DEPT_MGR | AUDITOR |
|---|---|---|---|---|---|
| `notification.send` | ● | ● | ● | ◐ dept | — |
| `notification.template.manage` | ● | — | ● | — | — |
| `contactmessage.view` | ● | ○ | ● | ◐ dept | — |
| `contactmessage.manage` | ● | — | ● | — | — |
| `content.view` | ● | ○ | ● | ○ | ○ |
| `content.create` | ● | — | ● | — | — |
| `content.update` | ● | — | ● | — | — |
| `content.publish` | ● | ● | — | — | — |
| `faq.manage` | ● | — | ● | — | — |
| `media.upload` | ● | ● | ● | — | — |
| `review.moderate` | ● | — | ● | — | — |

### 3.14 Audit, Compliance & Data Rights

| Permission | SADMIN | CEO | AUDITOR |
|---|---|---|---|
| `audit.view` | ● | ○ | ● |
| `audit.export` | — | — | ● |
| `retention.manage` | ● | — | ● |
| `datarequest.manage` | ● | — | ● |

## 4. Public Role Capabilities

| Capability | GUEST | DONOR | CUSTOMER | BENEFICIARY_PORTAL | SPONSOR_REP |
|---|---|---|---|---|---|
| Browse site / shop / campaigns | ● | ● | ● | ● | ● |
| Submit help requests (5 kinds) | ● (contact fields) | ● | ● | ● | ● |
| Contact form | ● | ● | ● | ● | ● |
| Register / login | ● | — | — | — | — |
| Own profile & credentials | — | ● | ● | ● | ● |
| Own donations + receipts (PDF) | — | ● | — | — | — |
| Manage own recurring donation | — | ● | — | — | — |
| Own orders + tracking | — | ● | ● | — | — |
| Own help-request status/timeline | — | ● | ● | ● | ● |
| Own case status (read-only, masked detail) | — | — | — | ● | — |
| Own sponsorship agreements & installments | — | — | — | — | ● |
| Review submission (moderated) | — | ● | ● | — | — |

Public permissions are enforced by the same registry (family `public`) — a public session
can never satisfy an office permission code, and vice versa (portal-scoped tokens).

## 5. Scope Semantics

| Scope | Meaning (examples) |
|---|---|
| `global` | All records of the permission family. |
| `department:<id>` | Records owned by the department (welfare dept cases, store dept orders). |
| `assigned` | Only records where the user is the assignee (social worker's cases, help requests). |
| `own` | Only records tied to the actor's identity (donor's own donations, beneficiary's own case). |

## 6. Separation-of-Duties Pairs (enforced in services + regression tests)

| Action | May do | Must NOT also do |
|---|---|---|
| Expense creation | FIN_OFFICER, DEPT_MGR (dept) | approve own expense |
| Expense approval | CEO | create expenses |
| Assistance proposal | SOCIAL_WORKER | final-approve own proposal |
| Assistance final approval | DEPT_MGR (L1), CEO (L2) | have assessed the same case |
| Product publish | CEO / DEPT-level | be the last editor (edit lock applies) |
| Finance transaction create | FIN_OFFICER | approve it |
| Finance transaction approve | CEO | have created it |
| Order refund approve | FIN_OFFICER + CEO (two-person) | be the store manager who shipped |
| Help request fulfillment | SOCIAL_WORKER | unilaterally change money allocations |

## 7. Administration Rules

- Permissions live in DB (`Permission`, seeded); roles map via `RolePermission`; users via
  `UserRole` (with scope + validity window).
- Every permission check result for **mutations** is audit-logged (allow/deny).
- Adding a permission code = code (registry) + seed + matrix row here + tests — one PR.
- Role changes on `SUPER_ADMIN` require a second SUPER_ADMIN or are logged for the
  Auditor's review queue (compensating control while the team is small).
