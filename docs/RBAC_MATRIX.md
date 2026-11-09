# RBAC MATRIX — Roles & Permissions (initial complete registry)

> **Status:** Stage 1 (implemented per owner's STAGE 1 prompt, 2026-11-09; originally
> authored at Stage 0 revised). Binding baseline; new permissions added per stage must be
> appended here in the same stage (SPEC §6). Enforcement model: **deny by default** — a
> route/API/service is accessible only when the actor's role set carries the exact
> permission code; navigation visibility is cosmetic only (SPEC §4). Seeding: permissions
> and role mappings live in the database (seeded by `scripts/seed.ts`, idempotent) and are
> data, not code. The registry shipped in Stage 1 with **107 permissions** and the owner's
> **17 internal + 5 public roles** (D-012).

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

### Internal roles (office portal — `/office`) — owner STAGE 1 catalog, D-012

The owner's STAGE 1 prompt supersedes the Stage 0 ten-role catalog (the Stage 0
`DEPT_MANAGER`/`FIN_OFFICER`/`INV_OFFICER`/`PR_EDITOR`/`HR_OFFICER` rows were split into the
owner's finer-grained roles). Seeded mappings follow the Stage 0 matrices with the
correspondences shown.

| Code | Persian | Seeded from matrix | Notes |
|---|---|---|---|
| `SUPER_ADMIN` | مدیر ارشد سیستم | SADMIN column | Users/roles/settings owner; not a business operator. |
| `CEO` | مدیرعامل | CEO column | Final approvals, global read, content/campaign publish. |
| `OPERATIONS_MANAGER` | مدیر عملیات | DEPT_MANAGER | Department-scoped operations + approvals. |
| `FINANCE_MANAGER` | مدیر مالی | FIN_OFFICER + | + `order.refund.approve`, `sponsorship.manage`, `installment.manage`. |
| `FINANCE_OFFICER` | مسئول مالی | FIN_OFFICER | Records money, reconciles, issues receipts; no refund approval. |
| `SOCIAL_WORK_MANAGER` | مدیر امور مددکاری | DEPT_MANAGER (welfare) | L1 case approvals, assignment, program management. |
| `SOCIAL_WORKER` | مددکار اجتماعی | SOCIAL_WORKER | Intake/assessment/`assistance.propose` (همراه نور terminology in UI). |
| `EMPOWERMENT_MANAGER` | مدیر توانمندسازی | DEPT_MANAGER (empowerment) + producer.manage | Programs, enrollment, producers. |
| `STORE_MANAGER` | مدیر فروشگاه | STORE_MGR | Catalog + orders + shipments + returns + store inventory ops. |
| `PRODUCT_MANAGER` | مدیر محصول | STORE_MGR ⊂ catalog | Catalog/categories/producers; **no** `product.publish` (SoD keeps publish with CEO). |
| `INVENTORY_MANAGER` | مدیر انبار | INV_OFFICER | Warehouses, movements, stocktakes, production batches. |
| `ORDER_FULFILLMENT_OFFICER` | مسئول انجام سفارش | STORE_MGR ⊂ fulfillment | Shipments + returns + order views. |
| `HR_MANAGER` | مدیر منابع انسانی | HR_OFFICER | Departments, employees, `staff.membership.manage`. |
| `COMMUNICATION_MANAGER` | مدیر ارتباطات | PR_EDITOR | Content, announcements, contact inbox, campaigns, moderation. |
| `CONTENT_MANAGER` | مدیر محتوا | PR_EDITOR ⊂ content | Content pages, FAQ, media only. |
| `AUDITOR` | بازرس | AUDITOR | **Read-only everywhere** (§1.4 wins over §3.14: `retention.manage`/`datarequest.manage` are granted only to SUPER_ADMIN until their modules ship — matrix rows corrected). |
| `REPORT_VIEWER` | مشاهده‌گر گزارش‌ها | — (new) | `report.view` only. |

### Public roles (public portal — `/login`, `/account`) — owner STAGE 1 catalog, D-012

| Code | Persian | Seeded capabilities (family `public`) |
|---|---|---|
| `DONOR` | خیر | `account.own.view`, `donation.own.view`, `order.own.view`, `helprequest.own.view`, `review.create`, `recurring.own.manage` |
| `CUSTOMER` | مشتری | `account.own.view`, `order.own.view`, `helprequest.own.view`, `review.create` |
| `BENEFICIARY` | همراه نور | `account.own.view`, `case.own.view`, `helprequest.own.view` |
| `CORPORATE_SPONSOR` | حامی سازمانی | `account.own.view`, `sponsorship.own.view` |
| `CORPORATE_REPRESENTATIVE` | نماینده حامی سازمانی | `account.own.view`, `sponsorship.own.view` |

`GUEST` (unauthenticated visitor) needs no role row — capabilities are public routes.
Portal isolation (§2 note) is enforced in the session layer: role resolution filters by
`role.portal == session.portal`, so a public session can never satisfy an office permission
and vice versa — regression-tested in `scripts/stage1_verify.mjs` §3.

Roles attach to `User`; public roles and internal roles never share a session boundary.
An internal employee may also hold public roles (e.g. buys from the shop) but in a
separate public session.

## 2.5 Stage 2 additions (implemented)

New permission codes (family in parentheses): `person.view/create/update/merge` (person),
`household.manage` (person), `case.update`, `case.assess` (case), `beneficiary.sensitive.view`
(beneficiary). Mappings: SADMIN all; `SOCIAL_WORK_MANAGER` person.*/merge + household +
case.update/assess + sensitive; `SOCIAL_WORKER` person.view/create/update + household +
case.update/assess + sensitive (own scope) — **assigned-only case visibility**; `CEO` and
`OPERATIONS_MANAGER` person.view (+ops: create/update/household/assess/sensitive);
`EMPOWERMENT_MANAGER`/`AUDITOR`/`HR_MANAGER` person.view only (auditor stays masked — no
sensitive view, no document.view). `person.merge` is held only by SADMIN +
SOCIAL_WORK_MANAGER.

## 2.6 Stage 3 additions (implemented)

New permission codes (family in parentheses): `donor.view/update` (donation),
`donor.segment.manage` (donation), `donation.refund.propose` (donation),
`donation.refund.approve` (donation), `recurring.view/manage` (donation),
`sponsorship.document.manage` (sponsorship). Mappings: `FINANCE_MANAGER` donor.view/update
+ segments + refund.propose/**approve** + recurring.manage + sponsorship.document.manage;
`FINANCE_OFFICER` donor.view/update + refund.propose + recurring.view (no approve — SoD);
`CEO` donor.view + refund.approve + recurring.view + sponsorship.document.manage;
`COMMUNICATION_MANAGER` donor.view + donor.segment.manage (campaign ownership);
`SUPER_ADMIN`/`AUDITOR` donor.view + recurring.view (read-only, auditor stays read-only).

**Stage 3 separation-of-duties pairs (service-enforced + regression-tested):**

| Pair | Rule |
|---|---|
| `donation.refund.propose` ≠ `donation.refund.approve` | proposer cannot decide own refund |
| campaign owner ≠ `campaign.publish` | owner cannot approve/publish own campaign (even with the permission) |
| `SponsorContract.createdById` ≠ activator | creator cannot activate own contract |

**Sponsor portal isolation:** `CORPORATE_SPONSOR` public role is scoped —
`UserRole(scopeType="sponsor", scopeId=sponsor.id)` is the ONLY path to sponsor data;
representative revocation deletes the scoped role immediately (verified §10
stage3_verify).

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

## 8. Stage 4 additions (implemented)

**New permissions:** `certificate.issue` (program), `revenue_policy.view/manage` (finance),
`producer.entitlement.approve`, `producer.payout.create`, `producer.payout.approve`
(finance/CEO SoD), `store.dashboard.view` (order family); public:
`producer.own.view`, `producer.own.task.manage`.

**Role set changes:**

| Role | Stage 4 additions |
|---|---|
| `CEO` | `producer.entitlement.approve`, `producer.payout.approve`, `revenue_policy.manage`, `store.dashboard.view`, `certificate.issue` |
| `FINANCE_MANAGER` | `producer.entitlement.approve`, `producer.payout.create`, `revenue_policy.view` |
| `OPERATIONS_MANAGER` | `certificate.issue` |
| `SOCIAL_WORK_MANAGER` | `certificate.issue` |
| `EMPOWERMENT_MANAGER` | `production.view/manage`, `certificate.issue`, `inventory.view` |
| `STORE_MANAGER` | `store.dashboard.view`, `revenue_policy.view` |
| `PRODUCT_MANAGER` | `revenue_policy.view/manage` |
| `AUDITOR` | `revenue_policy.view`, `store.dashboard.view` (read-only kept) |
| `SUPER_ADMIN` | `revenue_policy.view`, `store.dashboard.view` |
| **`PRODUCER` (public, new)** | `account.own.view`, `producer.own.view`, `producer.own.task.manage`, `order.own.view` — portal scope = `UserRole(PRODUCER, scopeType="producer", scopeId=producer.id)` + `producers.portal_enabled` switch |

**SoD pairs added (§6):**

| Action | May do | Must NOT also do |
|---|---|---|
| Product publish | CEO (or holder of `product.publish`) | be the product's last editor |
| Payout approve/pay | CEO (L2 of producer payouts) | have created the payout batch |
| Producer earning approval | FINANCE_MANAGER / CEO | — (state machine: pending→approved→payable, blocked by open returns) |
| Producer portal grant | STORE_MANAGER / EMPOWERMENT_MANAGER (`producer.manage`) | — (token is one-time, shown once) |

**Producer data isolation:** every producer-portal query filters by the actor's
`producer` scope ids; foreign tasks/earnings/products are unreachable (verified in
`stage4_verify.mjs` §9). Revoking the scoped `UserRole` (or the global
`producers.portal_enabled` switch) kills portal access immediately.

## 9. Stage 5 additions (implemented)

**New permissions (13):** `finance.account.manage`, `finance.period.manage`,
`finance.bank.manage`, `finance.bank.reconcile`, `finance.disbursement.create`,
`finance.disbursement.approve`, `finance.disbursement.pay`,
`finance.transaction.reverse`, `finance.sync.run`, `transparency.manage`,
`transparency.publish`, `audit.finding.manage`, `finance.audit.view` — 13 new rows (
`finance.transaction.approve`/`create`, `ledger.view`, `finance.report.view/export`
already existed from Stage 1–3).

**Role set changes:**

| Role | Stage 5 additions |
|---|---|
| `SUPER_ADMIN` | `transparency.publish`, `finance.audit.view` (owner publication authority) |
| `CEO` | `finance.period.manage`, `finance.transaction.reverse`, `finance.disbursement.approve`, `transparency.manage`, `finance.audit.view` (+ existing `finance.transaction.approve`, `transparency.publish`) — CEO gates: L2 sign-off, period closing, snapshot approval |
| `FINANCE_MANAGER` | full finance console: `finance.account.manage`, `finance.period.manage`, `finance.bank.manage`, `finance.bank.reconcile`, `finance.disbursement.create/approve/pay`, `finance.transaction.reverse`, `finance.sync.run`, `transparency.manage`, `finance.audit.view`, `finance.transaction.approve` |
| `FINANCE_OFFICER` | `finance.bank.manage`, `finance.bank.reconcile`, `finance.disbursement.create/pay`, `finance.sync.run`, `finance.transaction.approve`, `finance.transaction.reverse`, `finance.audit.view` (no account/period management, no transparency manage, **no** `transparency.publish`) |
| `AUDITOR` | `finance.audit.view` (read-only portal), `audit.finding.manage` (findings are the only writable artifact), `finance.report.export` — still holds **zero** mutating finance permissions |

**Deliberate denials (deny-by-default, verified):** auditors cannot create/reverse
transactions or manage accounts/periods; finance roles cannot `transparency.publish`
(publish is owner/CEO authority only); a social worker gets 307-redirected from
`/office/finance` and `/office/audit-fin`; CEO cannot run the posting sync
(`finance.sync.run` is finance-console only).

**SoD pairs added (§6):**

| Action | May do | Must NOT also do |
|---|---|---|
| Financial transaction approval | holders of `finance.transaction.approve` | be the transaction's creator; sign the same transaction twice |
| Transaction reversal | `finance.transaction.reverse` (finance/CEO) | be an auditor (no mutation at all) |
| Disbursement approve | `finance.disbursement.approve` | have created the disbursement |
| Disbursement pay | `finance.disbursement.pay` | have created/approved the same disbursement |
| Transparency validate | `transparency.manage` | — (mechanical gate: creator may validate) |
| Transparency review/approve | CEO | be the snapshot creator |
| Transparency publish | `transparency.publish` (owner/CEO) | be the snapshot creator **or** its approver |
| Audit finding respond/resolve | finance roles | be recorded by an auditor as a mutation (audit findings are auditor-authored) |

**Public surface:** `GET /api/v1/public/transparency` is unauthenticated and serves only
the published snapshot payload after a per-read privacy re-scan (D-029) — no session, no
permission, no internal table access.

---

## 10. Stage 6 additions (implemented)

**New permissions (registry):**

| Family | Permission | Purpose |
|---|---|---|
| org | `org.location.manage` | Branches/operational locations |
| org | `org.team.manage` | Teams inside departments |
| org | `org.position.manage` | Job positions |
| org | `org.policy.manage` | Versioned organizational policies |
| org | `employee.skill.manage` | Employee skills |
| org | `employee.training.manage` | Trainings + participation |
| org | `employee.document.view` | Employee documents (P3, logged) |
| org | `employee.salary.view` | Salary/sensitive HR data (P3, logged) |
| workflow | `task.view` / `task.create` / `task.update` / `task.close` | Reusable task system |
| calendar | `calendar.view` / `calendar.manage` | Events, visits, invites |
| content | `content.review` / `content.archive` / `content.banner.manage` / `content.media.manage` / `content.menu.manage` / `content.testimonial.manage` | CMS gates beyond Stage 1's view/create/update/publish/faq |
| communication | `announcement.manage` | Internal announcements |
| communication | `message.history.view` | Outbox + delivery status |
| monitoring | `system.health.view` | Monitoring console (read-only) |
| monitoring | `monitor.job.run` | Trigger background runners |
| monitoring | `backup.record` | Record backup executions |
| report | `admin.dashboard.view` | Org-wide KPI dashboard |

**Role grants (delta):**

- **SUPER_ADMIN** — + org location/team/position/policy manage, task.\*, calendar.view/manage, admin dashboard, system health, job runners, backup record (configuration owner).
- **CEO** — + task.\*, calendar.view/manage, admin.dashboard.view, announcement.manage, system.health.view, org.policy.manage, employee.salary.view, full CMS (review/archive/banner/media/menu/testimonial).
- **HR_MANAGER** — + full org/HR console (all org.\* manages, employee.skill/training.manage, employee.document.view, employee.salary.view), task.\*, calendar.view/manage.
- **COMMUNICATION_MANAGER** — + announcement.manage, message.history.view, full CMS workflow (review/archive/banner/media/menu/testimonial + publish), task.view/create/update, calendar.view/manage, admin.dashboard.view.
- **CONTENT_MANAGER** — + content.review/archive/banner/media/menu/testimonial.manage, calendar.view.
- **AUDITOR** — + read-only: task.view, calendar.view, message.history.view, system.health.view, admin.dashboard.view (still NO mutating permissions).
- **Domain managers/workers** (OPERATIONS_MANAGER, FINANCE_MANAGER, FINANCE_OFFICER, SOCIAL_WORK_MANAGER, SOCIAL_WORKER, EMPOWERMENT_MANAGER, STORE_MANAGER) — + task participation (view/create/update, close for managers) and calendar.view (manage for team leads).

**Separation of duties (Stage 6 pairs, enforced in services):**

| Duty A | Duty B | Rule |
|---|---|---|
| CMS author/last editor | content reviewer | same actor denied (400) |
| CMS author/last editor | content publisher | same actor denied (400) |
| Task creator/assignee/escalation target | uninvolved users | only they (or `task.close`) drive status/priority |
| Settings writer | secret value reader | secrets masked on ALL reads (write-only, D-032) |

**P3 handling:** `Employee.baseSalaryToman` masked without `employee.salary.view`
(payload field stripped; `salaryMasked` flag instead) and every unmasked read audited as
`employee.salary.viewed`. Employee documents stay in private storage.

## Stage 7 authorization additions

| Subject | Boundary | Evidence |
|---|---|---|
| Task attachment readers | attachment must belong to the task in the URL (`task.view` alone is not sufficient for cross-task fetch) | `tasks.service.readTaskAttachment(taskId, docId)`; stage7 S-A regression |
| Checkout clients | CSRF double-submit now enforced on `POST /shop/checkout` (same as all mutating routes) | stage7 S-A |
| Role grant / revoke | takes effect on the NEXT request; revoke also revokes the user's sessions (401 or 403 on next call) | stage7 S-F |
| Auth-token issuance | reset/verify tokens never returned by API in production — delivered via communication center | SECURITY S7-01; unit pin |
| Ops probe | `/api/health` is deliberately unauthenticated but returns zero internal data | `src/app/api/health/route.ts` |
