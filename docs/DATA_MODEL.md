# DATA MODEL — Initial Logical Database Design

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Logical (engine-
> agnostic) model; the physical Prisma schema is generated per stage starting Stage 2 and
> documented here as it lands. Context numbering `[n]` refers to `BOUNDED_CONTEXTS.md`.
> Target DB: SQLite (platform) via Prisma — see DECISIONS D-004.

---

## 1. Conventions (apply to every table)

| Rule | Value |
|---|---|
| Primary key | `id String` (cuid/ULID), application-generated |
| Foreign keys | `<entity>Id String` + DB-level FK constraint |
| Timestamps | `createdAt DateTime`, `updatedAt DateTime` — UTC, on every table |
| Optimistic locking | `version Int` on tables with concurrent office edits (products, cases, settings) |
| Money | `amountToman Int` (integer Toman, never float, never formatted strings) |
| Enum fields | String + zod-validated enum at the boundary (SQLite has no native enum) |
| Boolean | `Bool`; soft delete marker `deletedAt DateTime?` (NULL = live) |
| Actor references | `createdById`, `updatedById` → `User.id` (nullable only for system/guest events) |
| Code columns | Human codes (`caseNo`, `receiptNo`, `orderNo`, `sku`, tracking codes) are `@unique` |
| Persian text | stored as-is (UTF-8); Persian digits are display-only, never stored |

**No duplicate entities:** natural-person attributes exist **only** in `Person [2]`;
`Donor`, `Beneficiary`, `Employee`, `Producer`, representatives all reference `personId`.
Organizations exist only as `CorporateSponsor`. Stock truth exists only in `[12]`; ledger
truth only in `[14]`.

## 2. Deletion & Retention Policy (soft vs hard)

| Class | Tables | Policy |
|---|---|---|
| **Never delete (append-only)** | `LedgerEntry`, `ReversalEntry`, `InventoryMovement`, `OrderStatusHistory`, `AuditLog`, `BeneficiaryStatusHistory`, `ProductPublishLog`, `DispatchLog`, `PersonMergeLog`, `CaseApproval` | No UPDATE of business columns, no DELETE — enforced in services; corrections only as reversal/compensating rows |
| **Soft delete only** | `User`, `Person`, `Beneficiary`, `Product`, `ContentPage`, `MediaAsset`, `Employee`, `Donor`, `CorporateSponsor`, `EmpowermentProgram`, `Campaign`, `Warehouse`, `InventoryItem`, `ProductCategory` | `deletedAt` set; unique indexes are partial (`WHERE deletedAt IS NULL`) so codes can be reused |
| **Status-transition (no delete)** | `SupportCase`, `Donation`, `Order`, `Expense`, `SponsorshipAgreement`, `RecurringDonation`, `HelpRequest` | Terminal states (`cancelled`, `rejected`, `archived`) — rows are never removed |
| **Hard delete allowed** | `Cart`/`CartItem` (abandoned > 90d), `Session` (expired), `Notification` (read + > retention), `StockReservation` (released/expired) | Scheduled cleanup jobs |

Retention & subject-rights (access/correction/deletion) tracked in `RetentionPolicy`,
`DataRequest` [19].

## 3. Financial Integrity Requirements (SPEC §10)

1. `LedgerEntry.transactionId` is globally unique; a business event posts one balanced
   set of entries inside one Prisma interactive transaction.
2. Corrections = `ReversalEntry` referencing the original entry (`reversedEntryId`
   unique — one reversal per entry); the original row is never edited.
3. `PaymentTransaction`, `Donation`, `Order` carry `idempotencyKey` (`@unique`) — replayed
   requests return the original result (API contract in `API_SPECIFICATION.md` §7).
4. Approvals separate duties: `Expense.createdById ≠ ExpenseApproval.approverId` and
   `CaseAssessment.assessorId` may not be the final `CaseApproval.approverId` — enforced
   in services AND checked by migration-level CHECK constraints where SQLite allows.
5. `Assistance` disbursement and `Order` checkout decrement/create rows in the same
   transaction as their ledger/movement rows — partial failure rolls back everything.
6. Every financial row is exportable to CSV with a stable row hash (`GeneratedReport.rowhash`).

## 4. Sensitive Data Classification

| Class | Meaning | Examples | Handling |
|---|---|---|---|
| **P0 public** | Publishable | product info, campaign progress, published FAQ, transparency snapshot | no restriction |
| **P1 internal** | Any staff account | orders, donations (amounts, donors), inventory, content drafts | office session + permission |
| **P2 personal** | Identifying personal data | name, phone, email, address, family composition | office permission + field-level gate; never in logs/URLs/analytics |
| **P3 highly sensitive** | Harmful if exposed | national ID, medical/psychological notes, financial hardship details, beneficiary documents, guardian data | P3 permission set + encryption-at-rest for document storage + access logged per read; masked in lists |

P2/P3 fields concentrate in `[2] Person`, `[3] Beneficiary*`, `[4] CaseAssessment` and
documents. Rules: never in public API payloads; never in query strings; never in log
lines (scrubbed by `lib/log`); document storage outside `public/`, streamed through an
authorized endpoint only (`SECURITY_ARCHITECTURE.md` §6).

## 5. Entity Catalog by Context

Format: **Entity** — key fields (`PK`/`FK`/`UQ` marked) · uniques · hot indexes ·
deletion class (§2) · sensitivity.

### [1] IAM
- **User** — id, email `UQ nullable`, phone `UQ nullable`, displayNameFa, status(active/locked/disabled), lastLoginAt · idx(phone) · soft · P2
- **Credential** — id, userId `FK UQ`, passwordHash, algo, failedAttempts, lockedUntil, lastChangedAt · hard-delete never (rotate rows) · P3
- **Session** — id, userId `FK`, portal(public/office), tokenHash `UQ`, ip, userAgent, expiresAt, revokedAt, createdIp · idx(userId, portal), idx(expiresAt) · hard (expired purge) · P2
- **Role** — id, code `UQ`, nameFa, isSystem · none · soft · P1
- **Permission** — id, code `UQ`, family, descriptionEn · idx(family) · soft · P1
- **RolePermission** — roleId `FK`, permissionId `FK` · `UQ(roleId, permissionId)` · n/a · P1
- **UserRole** — userId `FK`, roleId `FK`, scopeType(global/department), scopeId nullable, validFrom, validTo nullable · `UQ(userId, roleId, scopeType, scopeId)` · n/a · P1
- **StaffMembership** — id, userId `FK UQ`, employeeNo `UQ`, departmentId `FK nullable`, status(active/suspended/ended), joinedAt, endedAt · soft · P2

### [2] People & Relationships
- **Person** — id, firstName, lastName, nationalId `UQ nullable` (P3), birthDate, phone `UQ nullable`, email, address `P2`, dedupKey `UQ` · idx(lastName+firstName) · soft · P2/P3
- **Donor** — id, personId `FK UQ`, donorCode `UQ`, notes, firstGiftAt · soft · P2
- **CorporateSponsor** — id, name `UQ`, economicCode `UQ nullable`, phone, email, website, contactPersonId `FK→Person` · soft · P1
- **SponsorRepresentative** — id, sponsorId `FK`, personId `FK`, title · `UQ(sponsorId, personId)` · hard · P2
- **PersonMergeLog** — id, survivorId `FK`, mergedId `FK`, reason, actorId, at · append · P2

### [3] Beneficiary Management
- **Beneficiary** — id, personId `FK UQ`, beneficiaryCode `UQ`, status(intake/active/suspended/archived), intakeAt, caseWorkerDefaultId `FK nullable` · idx(status) · soft · P3
- **FamilyMember** — id, beneficiaryId `FK`, firstName, lastName, relation, birthDate, nationalId nullable `P3`, isDependent · idx(beneficiaryId) · soft · P3
- **BeneficiaryDocument** — id, beneficiaryId `FK`, kind(id_card/medical/financial/photo/other), storagePath, mimeType, sizeBytes, checksum, uploadedById `FK`, archivedAt · idx(beneficiaryId, kind) · soft · P3
- **BeneficiaryStatusHistory** — id, beneficiaryId `FK`, fromStatus, toStatus, reason, actorId, at · append · P2

### [4] Support Case Management
- **SupportCase** — id, caseNo `UQ`, beneficiaryId `FK`, categoryCode, status(intake/assessment/awaiting_approval/approved/active/rejected/closed), priority, openedAt, closedAt, createdById · idx(status, priority), idx(beneficiaryId) · status-transition · P3
- **CaseAssessment** — id, caseId `FK`, assessorId `FK`, assessedAt, needsSummary `P3`, recommendation, score · idx(caseId) · soft · P3
- **CaseAssignment** — id, caseId `FK`, socialWorkerId `FK`, isPrimary, assignedAt, unassignedAt · `UQ(caseId, socialWorkerId)` · hard · P1
- **CaseApproval** — id, caseId `FK`, level, approverId `FK`, decision(pending/approved/rejected), decidedAt, note · append · P1
- **Assistance** — id, caseId `FK`, kind(cash/goods/service), amountToman nullable, inventoryItemId `FK nullable`, status(proposed/approved/disbursed/reversed), approvedById, disbursedAt, ledgerTransactionId `FK nullable` · idx(caseId, status) · status-transition · P2
- **CaseDocument** — same shape as BeneficiaryDocument + caseId `FK` · soft · P3

### [5] Donation Management
- **Donation** — id, receiptNo `UQ`, donorId `FK nullable`(anonymous), kind(general/sadaqah/fitriyah/kaffarah/campaign/case_directed/sponsorship), amountToman, channel(online/office/transfer/moneybox), paymentTransactionId `FK nullable`, campaignId `FK nullable`, caseId `FK nullable`, sponsorshipAgreementId `FK nullable`, idempotencyKey `UQ nullable`, status(pending/verified/failed/reversed), receivedAt · idx(donorId, receivedAt), idx(kind, status) · status-transition · P1
- **RecurringDonation** — id, donorId `FK`, kind, amountToman, frequency(daily/weekly/monthly), startDate, endDate nullable, nextRunAt, status(active/paused/cancelled), gatewayToken · idx(status, nextRunAt) · status-transition · P1
- **DonationAllocation** — id, donationId `FK`, targetType(case/campaign/general_fund/program), targetId nullable, amountToman, ledgerTransactionId `FK` · idx(donationId) · append · P1
- **HelpRequest** — id, trackingCode `UQ` (`NEC-YYMMDD-XXXX`), kind(skill/in_kind/sadaqah/fitriyah_kaffarah/moneybox), personId `FK nullable`, contactName, contactPhone `P2`, payloadJson, status(new/in_review/scheduled/fulfilled/rejected/archived), assignedToId `FK nullable`, sourceVersion · idx(kind, status) · status-transition · P2
- **MoneyBox** — id, helpRequestId `FK UQ`, boxSerial `UQ`, lifecycle(requested/delivered/saving/announced/collected), collectedAmountToman nullable, collectedAt · soft · P1
- **DonationReceipt** — id, donationId `FK UQ`, serial `UQ`, issuedAt, pdfPath · append · P1

### [6] Campaign Management
- **Campaign** — id, slug `UQ`, titleFa, descriptionFa, goalToman, startsAt, endsAt nullable, status(draft/active/closed), contentPageId `FK nullable` · idx(status) · soft · P0
- **CampaignUpdate** — id, campaignId `FK`, bodyFa, isPublic, publishedAt · soft · P0

### [7] Corporate Sponsorship
- **SponsorshipAgreement** — id, agreementNo `UQ`, sponsorId `FK`, scope, committedToman, startsAt, endsAt nullable, status(draft/active/expired/terminated) · idx(sponsorId) · status-transition · P1
- **SponsorshipInstallment** — id, agreementId `FK`, dueAt, amountToman, status(planned/paid/overdue/waived), donationId `FK UQ nullable` · idx(agreementId, status) · status-transition · P1

### [8] Empowerment Programs
- **EmpowermentProgram** — id, code `UQ`, titleFa, kind(training/workshop/employment/microgrant), capacity, startsAt, endsAt, status(draft/active/completed) · soft · P1
- **ProgramEnrollment** — id, programId `FK`, beneficiaryId `FK`, enrolledAt, status(active/completed/withdrawn/expelled) · `UQ(programId, beneficiaryId)` · status-transition · P3
- **ProgramAttendance** — id, enrollmentId `FK`, sessionDate, present · `UQ(enrollmentId, sessionDate)` · hard · P2
- **ProgramOutcome** — id, enrollmentId `FK UQ`, outcome(graduate/employed/producer/dropped), note, at · append · P2

### [9] Product & Catalog
- **Producer** — id, beneficiaryId `FK UQ`, craftType, revenueSharePercent, joinedAt, status(active/paused) · soft · P2
- **Product** — id, sku `UQ`, nameFa, descriptionFa, storyFa, categoryId `FK`, producerId `FK`, priceToman, status(draft/review/published/archived), publishedAt, version · idx(status), idx(categoryId) · soft · P0
- **ProductCategory** — id, slug `UQ`, nameFa, sortOrder · soft · P0
- **ProductImage** — id, productId `FK`, storagePath, sortOrder, isPrimary · idx(productId) · soft · P0
- **ProductPublishLog** — id, productId `FK`, fromStatus, toStatus, actorId, at · append · P1

### [10] Production
- **ProductionBatch** — id, batchNo `UQ`, producerId `FK nullable`, programId `FK nullable`, status(planned/in_progress/completed/cancelled), startedAt, completedAt · status-transition · P1
- **ProductionBatchLine** — id, batchId `FK`, productId `FK`, qtyPlanned, qtyProduced · hard · P1
- **MaterialConsumption** — id, batchId `FK`, inventoryItemId `FK`, qty, movementId `FK UQ` · append · P1

### [11] E-commerce
- **Cart** — id, userId `FK nullable`, guestToken nullable, status(open/converted/abandoned) · `UQ` one open cart per identity · hard · P1
- **CartItem** — id, cartId `FK`, productId `FK`, qty, unitPriceToman (snapshot) · hard · P1
- **Order** — id, orderNo `UQ`, userId `FK nullable`, status(pending_payment/paid/processing/shipped/delivered/cancelled/refunded), subtotalToman, discountToman, shippingToman, totalToman, paymentTransactionId `FK`, idempotencyKey `UQ`, placedAt · idx(userId, placedAt), idx(status) · status-transition · P1
- **OrderItem** — id, orderId `FK`, productId `FK`, productNameFa, qty, unitPriceToman, lineTotalToman · hard · P1
- **OrderStatusHistory** — id, orderId `FK`, fromStatus, toStatus, actorId nullable, note, at · append · P1

### [12] Inventory
- **Warehouse** — id, code `UQ`, nameFa, isDefault · soft · P1
- **InventoryItem** — id, sku `UQ nullable`, nameFa, unit(piece/kg/liter/box), kind(material/finished_goods/donation_goods), reorderLevel, isStocked · soft · P1
- **InventoryMovement** — id, itemId `FK`, warehouseId `FK`, kind(receipt/issue/adjust/transfer_in/transfer_out/reserve/release), qtyDelta (signed int), refType(production/order/assistance/donation_in/stocktake/manual), refId, reason, idempotencyKey `UQ nullable`, actorId, at · idx(itemId, warehouseId, at), idx(refType, refId) · append · P1
- **InventoryBalance** — id, itemId `FK`, warehouseId `FK`, qty · `UQ(itemId, warehouseId)` — transactionally maintained cache of Σ qtyDelta · n/a · P1
- **StockReservation** — id, itemId `FK`, warehouseId `FK`, orderId `FK nullable`, qty, status(held/consumed/released), expiresAt · idx(status, expiresAt) · hard · P1

### [13] Order Fulfillment
- **Shipment** — id, orderId `FK UQ`, method(post/courier/pickup), trackingNo, status(pending/packed/shipped/delivered/failed), shippedAt, deliveredAt · idx(status) · status-transition · P1
- **ShipmentItem** — id, shipmentId `FK`, orderItemId `FK`, qty · hard · P1
- **ReturnRequest** — id, rmaNo `UQ`, orderId `FK`, reason, status(requested/approved/received/refunded/rejected), restock, decidedById, decidedAt · status-transition · P1
- **ReturnLine** — id, returnId `FK`, orderItemId `FK`, qty · hard · P1

### [14] Finance & Accounting
- **LedgerAccount** — id, code `UQ`, nameFa, type(asset/liability/income/expense/equity), isCash · soft · P1
- **LedgerEntry** — id, transactionId `UQ`, accountId `FK`, direction(debit/credit), amountToman, occurredAt, refType, refId, memo, createdById · idx(accountId, occurredAt), idx(refType, refId) · append · P1
- **ReversalEntry** — id, reversedEntryId `FK UQ`, transactionId `UQ`, reason, createdById, at · append · P1
- **PaymentTransaction** — id, gateway(mock/psp_tbd), gatewayRef `UQ nullable`, amountToman, status(initiated/redirected/verified/failed/reversed), authority, refNumber, idempotencyKey `UQ`, initiatedByUserId nullable, verifiedAt, sanitizedPayloadJson · idx(status), idx(initiatedByUserId) · status-transition · P1
- **Expense** — id, expenseNo `UQ`, categoryCode, amountToman, descriptionFa, incurredAt, status(draft/submitted/approved/rejected/paid/reversed), createdById, ledgerTransactionId `UQ nullable` · idx(status) · status-transition · P1
- **ExpenseApproval** — id, expenseId `FK`, approverId `FK`, decision, decidedAt, note · append · P1
- **ReconciliationBatch** — id, periodStart, periodEnd, expectedToman, countedToman, diffToman, status(open/closed), reconciledById, note · soft · P1

### [15] Reporting & Transparency
- **ReportDefinition** — id, code `UQ`, titleFa, kind(kpi/tabular/financial), configJson · soft · P1
- **GeneratedReport** — id, definitionId `FK`, paramsJson, fileUrl nullable, requestedById, generatedAt, rowHash · append · P1
- **TransparencySnapshot** — id, periodCode `UQ` (e.g. `1404-Q2`), figuresJson, isVerified, publishedAt, publishedById · append · P0

### [16] Organization & HR
- **Department** — id, code `UQ`, nameFa, parentId `FK nullable` · soft · P1
- **Position** — id, titleFa, departmentId `FK` · soft · P1
- **Employee** — id, personId `FK UQ`, employeeNo `UQ`, positionId `FK`, hiredAt, terminatedAt nullable, status(active/terminated) · soft · P2
- **EmploymentHistory** — id, employeeId `FK`, fromPositionId `FK nullable`, toPositionId `FK nullable`, fromAt, toAt nullable, note · append · P2

### [17] Notifications & Communication
- **Notification** — id, userId `FK`, templateId `FK nullable`, channel(in_app/email/sms), titleFa, bodyFa, entityType, entityId, sentAt, readAt · idx(userId, readAt) · hard after retention · P1
- **NotificationTemplate** — id, code `UQ`, channel, subjectFa, bodyFa, varsJson · soft · P1
- **ContactMessage** — id, nameFa, phone, email nullable, subject, body, status(new/read/answered/archived), assignedToId nullable, receivedAt · idx(status) · status-transition · P2
- **DispatchLog** — id, notificationId `FK`, channel, status(queued/sent/failed), providerRef, at · append · P1

### [18] Content Management
- **ContentPage** — id, slug `UQ`, titleFa, bodyFa, status(draft/review/published), authorId `FK`, publishedAt, seoJson, version · idx(status) · soft · P0
- **FaqEntry** — id, questionFa, answerFa, sortOrder, status(published/hidden) · soft · P0
- **Announcement** — id, titleFa, bodyFa, audience(all/donors/office), status(draft/published/archived), publishAt · soft · P0/P1
- **MediaAsset** — id, storagePath, mimeType, sizeBytes, checksum `UQ`, altFa, uploadedById · soft · P0
- **DonorReview** — id, personId `FK nullable`, displayNameFa, rating, bodyFa, status(pending/approved/rejected), moderatedById, moderatedAt · status-transition · P0

### [19] Audit & Compliance
- **AuditLog** — id, actorUserId `FK nullable`, roleSnapshot, action, entityType, entityId, beforeJson, afterJson, requestId, ip, userAgent, at · idx(entityType, entityId), idx(actorUserId, at), idx(at) · append · P2
- **RetentionPolicy** — id, entityType `UQ`, keepMonths, action(archive/anonymize) · n/a · P1
- **DataRequest** — id, personId `FK`, kind(access/correction/deletion), status(received/in_progress/done/rejected), handledById, requestedAt, resolvedAt · status-transition · P3

### [20] System Configuration
- **SystemSetting** — id, key `UQ`, valueJson, valueType, updatedById, version · n/a · P1
- **FeatureFlag** — id, key `UQ`, enabled, note · n/a · P1
- **LookupValue** — id, family, code, labelFa, sortOrder · `UQ(family, code)` · n/a · P1

## 6. ER Diagrams (Mermaid)

Attributes shown are the identity/unique/key subset; full field lists are in §5.
`UK` = unique, timestamps omitted for brevity (every entity has createdAt/updatedAt).

### 6.1 Platform — IAM, Audit, Configuration

```mermaid
erDiagram
  USER ||--o| CREDENTIAL : "authenticates with"
  USER ||--o{ SESSION : "opens"
  USER }o--o{ ROLE : "via USER_ROLE"
  ROLE ||--o{ ROLE_PERMISSION : ""
  PERMISSION ||--o{ ROLE_PERMISSION : ""
  USER ||--o{ STAFF_MEMBERSHIP : "may hold"
  DEPARTMENT |o--o{ STAFF_MEMBERSHIP : "scopes"
  USER ||--o{ AUDIT_LOG : "acts in"

  USER {
    string id PK
    string email UK
    string phone UK
    string status
  }
  CREDENTIAL {
    string id PK
    string userId FK
    string passwordHash
    datetime lockedUntil
  }
  SESSION {
    string id PK
    string userId FK
    string portal
    string tokenHash UK
    datetime expiresAt
    datetime revokedAt
  }
  ROLE {
    string id PK
    string code UK
  }
  PERMISSION {
    string id PK
    string code UK
    string family
  }
  USER_ROLE {
    string userId FK
    string roleId FK
    string scopeType
    string scopeId
  }
  STAFF_MEMBERSHIP {
    string id PK
    string userId FK
    string employeeNo UK
    string status
  }
  AUDIT_LOG {
    string id PK
    string actorUserId FK
    string action
    string entityType
    string entityId
    string requestId
  }
```

### 6.2 People & Beneficiaries

```mermaid
erDiagram
  PERSON ||--o| DONOR : "gives as"
  PERSON ||--o| BENEFICIARY : "served as"
  PERSON ||--o| EMPLOYEE : "works as"
  PERSON }o--o{ CORPORATE_SPONSOR : "represents"
  BENEFICIARY ||--o{ FAMILY_MEMBER : "has"
  BENEFICIARY ||--o{ BENEFICIARY_DOCUMENT : "attaches"
  BENEFICIARY ||--o{ BENEFICIARY_STATUS_HISTORY : "transitions"

  PERSON {
    string id PK
    string nationalId UK
    string phone UK
    string address
  }
  DONOR {
    string id PK
    string personId FK
    string donorCode UK
  }
  BENEFICIARY {
    string id PK
    string personId FK
    string beneficiaryCode UK
    string status
  }
  FAMILY_MEMBER {
    string id PK
    string beneficiaryId FK
    string relation
    string nationalId
  }
  BENEFICIARY_DOCUMENT {
    string id PK
    string beneficiaryId FK
    string kind
    string storagePath
  }
  BENEFICIARY_STATUS_HISTORY {
    string id PK
    string beneficiaryId FK
    string fromStatus
    string toStatus
  }
  CORPORATE_SPONSOR {
    string id PK
    string name UK
    string contactPersonId FK
  }
```

### 6.3 Support Cases

```mermaid
erDiagram
  BENEFICIARY ||--o{ SUPPORT_CASE : "subject of"
  SUPPORT_CASE ||--o{ CASE_ASSESSMENT : "assessed by"
  SUPPORT_CASE ||--o{ CASE_ASSIGNMENT : "assigned to"
  SUPPORT_CASE ||--o{ CASE_APPROVAL : "decided in"
  SUPPORT_CASE ||--o{ ASSISTANCE : "receives"
  SUPPORT_CASE ||--o{ CASE_DOCUMENT : "attaches"
  ASSISTANCE }o--o| LEDGER_ENTRY : "disbursed via"
  INVENTORY_ITEM }o--o| ASSISTANCE : "goods"

  SUPPORT_CASE {
    string id PK
    string caseNo UK
    string beneficiaryId FK
    string status
    string priority
  }
  CASE_ASSESSMENT {
    string id PK
    string caseId FK
    string assessorId FK
    string needsSummary
  }
  CASE_ASSIGNMENT {
    string id PK
    string caseId FK
    string socialWorkerId FK
    bool isPrimary
  }
  CASE_APPROVAL {
    string id PK
    string caseId FK
    string approverId FK
    string decision
  }
  ASSISTANCE {
    string id PK
    string caseId FK
    string kind
    int amountToman
    string status
  }
  CASE_DOCUMENT {
    string id PK
    string caseId FK
    string kind
    string storagePath
  }
```

### 6.4 Donations, Help Requests, Campaigns, Sponsorship

```mermaid
erDiagram
  DONOR ||--o{ DONATION : "gives"
  DONOR ||--o{ RECURRING_DONATION : "pledges"
  DONATION ||--o{ DONATION_ALLOCATION : "split into"
  DONATION ||--o| DONATION_RECEIPT : "receipted"
  DONATION }o--o| PAYMENT_TRANSACTION : "paid by"
  CAMPAIGN |o--o{ DONATION : "earmarks"
  CAMPAIGN ||--o{ CAMPAIGN_UPDATE : "posts"
  PERSON ||--o{ HELP_REQUEST : "submits"
  HELP_REQUEST ||--o| MONEY_BOX : "may open"
  SPONSORSHIP_AGREEMENT ||--o{ SPONSORSHIP_INSTALLMENT : "scheduled in"
  SPONSORSHIP_AGREEMENT |o--o{ DONATION : "realized as"

  DONATION {
    string id PK
    string receiptNo UK
    string donorId FK
    string kind
    int amountToman
    string channel
    string idempotencyKey UK
    string status
  }
  RECURRING_DONATION {
    string id PK
    string donorId FK
    string frequency
    int amountToman
    string status
  }
  DONATION_ALLOCATION {
    string id PK
    string donationId FK
    string targetType
    string targetId
    int amountToman
  }
  HELP_REQUEST {
    string id PK
    string trackingCode UK
    string kind
    string personId FK
    string status
  }
  MONEY_BOX {
    string id PK
    string helpRequestId FK
    string boxSerial UK
    string lifecycle
  }
  CAMPAIGN {
    string id PK
    string slug UK
    int goalToman
    string status
  }
  SPONSORSHIP_AGREEMENT {
    string id PK
    string agreementNo UK
    string sponsorId FK
    int committedToman
    string status
  }
  SPONSORSHIP_INSTALLMENT {
    string id PK
    string agreementId FK
    datetime dueAt
    int amountToman
    string status
  }
  DONATION_RECEIPT {
    string id PK
    string donationId FK
    string serial UK
  }
```

### 6.5 Livelihood — Programs, Catalog, Production, Inventory

```mermaid
erDiagram
  BENEFICIARY ||--o{ PROGRAM_ENROLLMENT : "enrolled"
  EMPOWERMENT_PROGRAM ||--o{ PROGRAM_ENROLLMENT : "has"
  PROGRAM_ENROLLMENT ||--o{ PROGRAM_ATTENDANCE : "attends"
  PROGRAM_ENROLLMENT ||--o| PROGRAM_OUTCOME : "results in"
  BENEFICIARY ||--o| PRODUCER : "may produce as"
  PRODUCER ||--o{ PRODUCT : "creates"
  PRODUCT_CATEGORY ||--o{ PRODUCT : "classifies"
  PRODUCT ||--o{ PRODUCT_IMAGE : "shown by"
  PRODUCER ||--o{ PRODUCTION_BATCH : "works on"
  PRODUCTION_BATCH ||--o{ PRODUCTION_BATCH_LINE : "yields"
  PRODUCTION_BATCH ||--o{ MATERIAL_CONSUMPTION : "consumes"
  INVENTORY_ITEM ||--o{ MATERIAL_CONSUMPTION : "consumed from"
  INVENTORY_ITEM ||--o{ INVENTORY_MOVEMENT : "moves by"
  WAREHOUSE ||--o{ INVENTORY_MOVEMENT : "at"
  WAREHOUSE ||--o{ INVENTORY_BALANCE : "holds"
  INVENTORY_ITEM ||--o{ INVENTORY_BALANCE : "sums to"
  INVENTORY_ITEM ||--o{ STOCK_RESERVATION : "reserved"

  PRODUCT {
    string id PK
    string sku UK
    string categoryId FK
    string producerId FK
    int priceToman
    string status
  }
  PRODUCER {
    string id PK
    string beneficiaryId FK
    int revenueSharePercent
  }
  INVENTORY_MOVEMENT {
    string id PK
    string itemId FK
    string warehouseId FK
    string kind
    int qtyDelta
    string refType
    string refId
    string idempotencyKey UK
  }
  INVENTORY_BALANCE {
    string id PK
    string itemId FK
    string warehouseId FK
    int qty
  }
  STOCK_RESERVATION {
    string id PK
    string itemId FK
    string orderId FK
    int qty
    string status
  }
  EMPOWERMENT_PROGRAM {
    string id PK
    string code UK
    string kind
    int capacity
  }
```

### 6.6 Commerce — Cart, Order, Fulfillment

```mermaid
erDiagram
  USER ||--o| CART : "one open"
  CART ||--o{ CART_ITEM : "contains"
  PRODUCT ||--o{ CART_ITEM : ""
  USER ||--o{ ORDER : "places"
  ORDER ||--o{ ORDER_ITEM : "lines"
  ORDER ||--o{ ORDER_STATUS_HISTORY : "transitions"
  ORDER ||--o| PAYMENT_TRANSACTION : "paid by"
  ORDER ||--o| SHIPMENT : "fulfilled by"
  SHIPMENT ||--o{ SHIPMENT_ITEM : "carries"
  ORDER_ITEM ||--o{ SHIPMENT_ITEM : ""
  ORDER ||--o{ RETURN_REQUEST : "may return"
  RETURN_REQUEST ||--o{ RETURN_LINE : "lines"
  ORDER_ITEM ||--o{ RETURN_LINE : ""

  CART {
    string id PK
    string userId FK
    string status
  }
  ORDER {
    string id PK
    string orderNo UK
    string userId FK
    string status
    int totalToman
    string idempotencyKey UK
  }
  ORDER_ITEM {
    string id PK
    string orderId FK
    string productId FK
    int qty
    int unitPriceToman
  }
  ORDER_STATUS_HISTORY {
    string id PK
    string orderId FK
    string fromStatus
    string toStatus
  }
  SHIPMENT {
    string id PK
    string orderId FK
    string trackingNo
    string status
  }
  RETURN_REQUEST {
    string id PK
    string rmaNo UK
    string orderId FK
    string status
  }
```

### 6.7 Finance & Accounting

```mermaid
erDiagram
  LEDGER_ACCOUNT ||--o{ LEDGER_ENTRY : "posts"
  LEDGER_ENTRY ||--o| REVERSAL_ENTRY : "reversed by"
  PAYMENT_TRANSACTION |o--o{ DONATION : "funds"
  PAYMENT_TRANSACTION |o--o{ ORDER : "pays"
  EXPENSE ||--o{ EXPENSE_APPROVAL : "approved in"
  EXPENSE }o--o| LEDGER_ENTRY : "posted as"
  RECONCILIATION_BATCH {
    string id PK
    datetime periodStart
    int diffToman
    string status
  }

  LEDGER_ACCOUNT {
    string id PK
    string code UK
    string type
    bool isCash
  }
  LEDGER_ENTRY {
    string id PK
    string transactionId UK
    string accountId FK
    string direction
    int amountToman
    string refType
    string refId
  }
  REVERSAL_ENTRY {
    string id PK
    string reversedEntryId FK
    string transactionId UK
    string reason
  }
  PAYMENT_TRANSACTION {
    string id PK
    string gatewayRef UK
    int amountToman
    string status
    string idempotencyKey UK
  }
  EXPENSE {
    string id PK
    string expenseNo UK
    int amountToman
    string status
    string createdById FK
  }
  EXPENSE_APPROVAL {
    string id PK
    string expenseId FK
    string approverId FK
    string decision
  }
```

### 6.8 Organization, Communication, Content, Reporting

```mermaid
erDiagram
  DEPARTMENT ||--o{ POSITION : "contains"
  POSITION ||--o{ EMPLOYEE : "filled by"
  EMPLOYEE ||--o{ EMPLOYMENT_HISTORY : "tracked in"
  USER ||--o{ NOTIFICATION : "receives"
  NOTIFICATION_TEMPLATE ||--o{ NOTIFICATION : "instantiates"
  NOTIFICATION ||--o{ DISPATCH_LOG : "delivered by"
  USER ||--o{ CONTENT_PAGE : "authors"
  USER ||--o{ DONOR_REVIEW : "moderates"
  REPORT_DEFINITION ||--o{ GENERATED_REPORT : "produces"
  USER ||--o{ GENERATED_REPORT : "requests"
  PERSON ||--o{ DATA_REQUEST : "requests rights"
  PERSON ||--o{ CONTACT_MESSAGE : "may write"

  DEPARTMENT {
    string id PK
    string code UK
    string parentId FK
  }
  EMPLOYEE {
    string id PK
    string personId FK
    string employeeNo UK
    string positionId FK
  }
  NOTIFICATION {
    string id PK
    string userId FK
    string channel
    datetime readAt
  }
  CONTACT_MESSAGE {
    string id PK
    string phone
    string status
  }
  CONTENT_PAGE {
    string id PK
    string slug UK
    string status
    int version
  }
  DONOR_REVIEW {
    string id PK
    string personId FK
    int rating
    string status
  }
  GENERATED_REPORT {
    string id PK
    string definitionId FK
    string rowHash
  }
  TRANSPARENCY_SNAPSHOT {
    string id PK
    string periodCode UK
    bool isVerified
  }
```

## 7. Index Strategy (summary)

- **Hot list screens:** composite indexes on `(status, priority)`, `(status, nextRunAt)`,
  `(userId, placedAt)`, `(itemId, warehouseId, at)`, `(entityType, entityId)` — defined
  with each stage's migration.
- **Search:** Persian full-text (name/title fields) via normalized `searchName` columns
  (Arabic yeh/kaf normalization, ZWNJ handling) — added where UI search ships.
- **Uniques are partial** on soft-delete tables (`WHERE deletedAt IS NULL`) — codes
  become reusable after archive.
- **FKs always indexed** (SQLite does not auto-index FK columns).

## 8. Migration Ordering (physical, Stage 2+)

1. M001 IAM core (User…StaffMembership) + seed roles/permissions per `RBAC_MATRIX.md`.
2. M002 People + Beneficiaries.
3. M003 Cases. 4. M004 Finance primitives + Donations. 5. M005 Campaigns + Sponsorship.
6. M006 Programs. 7. M007 Catalog + Inventory + Production. 8. M008 E-commerce +
Fulfillment. 9. M009 Org + Communication + Content + Reporting + Config + Audit views.
Every migration is reversible-checked and applied via `prisma migrate` (D-009); seeds are
idempotent.

## 9. Physical Schema — M001 (Stage 1, implemented)

> Prisma migration `20261108…_m001_identity_rbac_core` on SQLite (`db/custom.db`),
> generated from `prisma/schema.prisma`. This section documents the *real* schema;
> §5 above remains the full logical catalog for future stages.

**Implemented models (13):**

| Model | Notes vs §5 |
|---|---|
| `Person` | [2] minimal: firstName/lastName/nationalId(P3, unique)/phone(unique)/email/address/dedupKey(unique) |
| `User` | [1]: personId UQ→Person, email/phone UQ, displayNameFa, status(active/locked/disabled), mfaEnabled/mfaSecret/mfaConfirmedAt, soft delete |
| `Credential` | [1]: userId UQ, argon2id hash, failedAttempts, lockedUntil, mustChangePassword, lastChangedAt |
| `Session` | [1]: portal(public/office), tokenHash UQ (sha256 of 256-bit opaque token), ip/userAgent/createdIp, lastSeenAt, **idleExpiresAt** + **absoluteExpiresAt**, revokedAt/revokedReason; idx(userId,portal), idx(idleExpiresAt), idx(absoluteExpiresAt) |
| `Role` | [1]: code UQ, nameFa, portal(office/public), isSystem, soft |
| `Permission` | [1]: code UQ, family, descriptionEn; idx(family) |
| `RolePermission` | (roleId, permissionId) PK |
| `UserRole` | userId+roleId+scopeType+scopeId UQ, validFrom/validTo window, assignedById→User; `scopeId=""` when global (SQLite NULL-unique semantics) |
| `StaffMembership` | [1]: userId UQ, employeeNo UQ (EMP-####), departmentId→Department, status(active/suspended/ended) |
| `Department` | [16] minimal: code UQ, nameFa, self-parent |
| `StaffInvitation` (+`StaffInvitationRole`) | tokenHash UQ, status(pending/accepted/revoked/expired), expiresAt, invitedById, acceptedByUserId |
| `VerificationToken` | kind(email_verify/phone_verify/password_reset), tokenHash UQ, single-use (consumedAt), idx(identifier,kind) |
| `LoginHistory` | append-only: userId?, attemptedId, portal, success, reason, ip, userAgent; idx(userId,at), idx(attemptedId,at) |
| `AuditLog` | [19] append-only: actorUserId?, roleSnapshot, action, entityType/entityId, beforeJson/afterJson, success, requestId, ip, userAgent; idx(entityType,entityId), idx(actorUserId,at), idx(action), idx(at) |
| `Notification` | [17] in-app: userId, channel, titleFa/bodyFa, link, readAt; idx(userId,readAt) |

**Seed (idempotent, `scripts/seed.ts`):** 107 permissions · 22 roles (17 office + 5 public
per D-012) with full role-permission mappings from `RBAC_MATRIX.md` · 8 departments ·
bootstrap SUPER_ADMIN (env: `NEC_BOOTSTRAP_ADMIN_*`) · demo staff team (6 accounts) + 1
demo donor for role-aware verification (documented, removable).

**Deviations from the logical catalog (recorded):** `User.mfaSecret` stored on `User` (not
`Credential`) because MFA is an account property, not a password property; `UserRole.scopeId`
uses `""` instead of NULL to keep the 4-column unique constraint effective in SQLite.

## 10. Physical Schema — M002/M003 (Stage 2, implemented)

> Migrations `m002_people_households` + `m003_person_documents`. STAGE 2 scope:
> unified people registry, households, beneficiaries (همراهان نور), support cases.

**New/extended models (21):**

| Model | Notes |
|---|---|
| `Person` (+columns) | birthDate, preferredChannel, verificationStatus(unverified/pending/verified/failed), status(active/inactive/archived), registrationSource |
| `PersonRelation` | registry roles (donor/customer/beneficiary/employee/volunteer/corporate_representative/other) · UQ(personId, kind) |
| `PersonTag` | UQ(personId, tag) |
| `ConsentRecord` | kind (lookup consent_kind), granted, grantedAt, revokedAt — new row supersedes same kind |
| `PersonRelationship` | directed person↔person ties (household_relation lookups) · UQ(from,to,kind) · endedAt keeps history |
| `InteractionLog` | personId + optional caseId; kinds: note/call/sms/email/visit/meeting |
| `PersonMergeLog` | append-only merge trail (survivor, merged, reason, movedCounts JSON) |
| `PersonUpdateRequest` | portal profile-change requests; pending→approved/rejected by office |
| `PersonDocument` | registry attachments (private storage keys) |
| `Household` / `HouseholdMember` | member rows reference **Person** (correction vs §5's `FamilyMember`: DATA_MODEL §1 "no duplicate person attributes" wins) · active membership unique per person, endedAt preserves history |
| `Beneficiary` | personId UQ, beneficiaryCode `BEN-#####`, 8-status lifecycle, socio-economic profile (P3: healthStatus/healthNotes/socialCircumstances/economicCircumstances/needsSummary), version (optimistic lock) |
| `BeneficiaryStatusHistory` | append-only transitions |
| `BeneficiaryDocument` | private storage, kind-gated (identity/medical/…) |
| `SupportCase` | caseNo `CASE-1405-####` (Jalali year), category (LookupValue case_category — configurable), 14-state workflow, amounts (requested/estimated/approved/collected/paid/remaining-computed), primary worker, closure reason, version |
| `CaseStatusHistory` / `CaseAssignment` / `CaseAssessment` / `CaseApproval` / `CaseTask` / `CaseDocument` / `Assistance` | per §5; assessments carry P3 needsSummary; approvals record L1/L2 |
| `SystemSetting` / `LookupValue` | [20] configurable duplicate rules, approval threshold; lookup families: case_category, household_relation, person_relation_kind, preferred_channel, registration_source, housing_status, education_level, employment_status, consent_kind |

**Deviations recorded:** (1) `FamilyMember` table replaced by `HouseholdMember → Person`
(anti-duplication rule §1); (2) actor columns on Stage 2 tables (assessorId, approverId,
uploadedById, …) are **logical** User references without DB FKs — keeps the User model
free of ~15 back-relations; integrity is application-enforced and audited; (3) case
`relatedCampaignId` is a plain string until Campaign ships (Stage 4).

## 11. Physical Schema — M004 (Stage 3, implemented)

> Migration `m004_donations_fundraising`. STAGE 3 scope: donor management, donation types,
> payment processing, allocation ledger, campaigns, recurring plans, corporate sponsorship,
> notification preferences, reconciliation. Financial rules per §3 and D-017/D-018.

**New models (20):**

| Model | Notes |
|---|---|
| `DonorProfile` | donor persona over registry Person (UQ personId — no duplicate accounts), donorCode `DON-#####`, isAnonymousPublic, communicationPrefsJson, givingNotes (internal) |
| `DonorSegment` / `DonorSegmentMember` | manual segmentation v1 (reports add computed views) |
| `CorporateSponsor` | legal persona: sponsorCode `SPO-####`, registrationNo/economicCode/legalNationalId (P2), status |
| `SponsorRepresentative` | UQ(sponsorId, personId); userId links the portal account; status active/revoked |
| `SponsorContract` | contractNo `CTR-1405-####`, totalCommittedToman, status draft/active/completed/terminated, approvedById (SoD ≠ creator) |
| `SponsorContractCase` | supported cases (logical caseId ref) |
| `SponsorInstallment` | UQ(contractId, seq) schedule; status pending/paid/overdue/cancelled; paid rows link donationId |
| `SponsorDocument` | private storage (never public URLs), sponsor-prefixed keys |
| `Campaign` | campaignNo `CAMP-1405-###`, goalAmountToman, startAt/endAt, 8-status lifecycle (D-019), visibility, donationOptionsJson, termsFa, ownerUserId, approvedByUserId (SoD), version |
| `CampaignCase` | UQ(campaignId, caseId) |
| `Donation` | donationNo `DN-1405-#####`; type general/case/campaign/recurring/corporate/in_kind; restriction unrestricted/case/campaign/program; **isMonetary distinguishes money from in-kind** (amountToman=0 + inKindDescription/inKindValueToman); channel online_gateway/bank_transfer/pos/cash/in_kind/recurring_auto/other; status pending/verified/failed/refunded/partially_refunded/cancelled; refundedToman; donor snapshots for guests |
| `PaymentTransaction` | one row per gateway attempt: authority (UQ), idempotencyKey (UQ), amountToman, status initiated/redirected/success/failed/expired/reversed, referenceNo, redacted callbackPayloadJson, expiresAt (15 min TTL) |
| `Refund` | proposed → approved/rejected (SoD proposer≠approver) → processed (gatewayReference); blocked while allocations active |
| `DonationReceipt` | receiptNo `RC-1405-#####`, UQ donationId (one receipt per donation, auto-issued on verification), donorLabelFa honors anonymity |
| `DonationAllocation` | **append-only signed ledger (D-017)**: kind allocation/reversal, targetType case/campaign/program/general_pool, signed amountToman; balances derived by Σ |
| `RecurringDonationPlan` | planNo `RDP-1405-####`, frequency daily/weekly/monthly, providerRef (opaque mandate — never card data, D-018), status active/paused/cancelled/completed, failureCount, nextChargeAt, sandboxNextOutcome (documented test hook) |
| `OutboundMessage` | email/SMS delivery abstraction log (console transport until OD-04/OD-05); kind, status queued/sent/failed |
| `DonorNotificationPreference` | UQ userId; per-kind × per-channel matrix (JSON, validated) |
| `ReconciliationBatch` | batchNo `RCB-1405-####`, period window, transaction/verified/failed/orphan counts, totals, mismatchesJson — closed batches are immutable records |

**Code conventions:** `DN-1405-00001`, `RC-1405-00001`, `CAMP-1405-001`, `RDP-1405-0001`,
`CTR-1405-0001`, `SPO-0001`, `DON-00001`, `RCB-1405-0001` (Jalali year segment, race-safe
generators in `src/modules/codes.ts`).

**ER fragment (implemented):**

```mermaid
erDiagram
    Person ||--o| DonorProfile : "is"
    DonorProfile ||--o{ Donation : gives
    DonorProfile ||--o{ RecurringDonationPlan : mandates
    CorporateSponsor ||--o{ SponsorContract : signs
    CorporateSponsor ||--o{ Donation : gives
    SponsorRepresentative }o--|| CorporateSponsor : "authorized for"
    SponsorContract ||--o{ SponsorInstallment : "schedule"
    Donation ||--o{ PaymentTransaction : "gateway attempts"
    Donation ||--o{ DonationAllocation : "funding ledger (signed)"
    Donation ||--o| DonationReceipt : receipt
    Donation ||--o{ Refund : refunds
    Campaign ||--o{ Donation : receives
    Campaign ||--o{ DonationAllocation : funded-by
    Campaign ||--o{ CampaignCase : supports
    SupportCase ||--o{ DonationAllocation : funded-by
    RecurringDonationPlan ||--o{ Donation : charges
```

**Deviations recorded:** case/campaign/program/sponsor targets on `Donation`,
`DonationAllocation`, `CampaignCase`, `SponsorContractCase` are **logical** references
(application-enforced, audited) consistent with the Stage 2 actor-column convention;
`SupportCase.collectedAmountToman` is now maintained by the allocation recompute (Stage 2
deferred note resolved).

---

## 12. Physical Schema — M005 (Stage 4, implemented)

> Migration `m005_empowerment_commerce`. STAGE 4 scope: empowerment programs &
> participants, production workshops/orders/tasks/QC, product catalog, producers,
> revenue share (versioned policies + immutable producer ledger), orders/returns/
> invoices, shipments, warehouses/inventory with reservations. Rules per D-020…D-024.

**Modified (1):** `PaymentTransaction` — `donationId` is now optional; added
`subjectType ("donation" | "order")` and `orderId` (D-020). Donation and checkout
idempotency keys are namespaced by subject.

**New models (28):**

| Model | Notes |
|---|---|
| `EmpowermentProgram` | programNo `PRG-1405-###`; category via `program_category` lookup (vocational_training, handicrafts, home_production, employment, entrepreneurship, equipment_support, business_development); objectives/audience/eligibility, capacity, budgetToman; 6-status lifecycle (draft/active/paused/completed/cancelled/archived) |
| `ProgramTrainer` / `ProgramDocument` | trainers (name+field, optional user link); private-storage documents (never public URLs) |
| `ProgramEnrollment` | enrollmentNo `ENR-1405-####`; UQ(programId, beneficiaryId); status enrolled/active/completed/dropped/expelled; progressPercent; employmentOutcome (referred/interviewed/employed/self_employed); productionCapability; certificateNo `CRT-1405-####` (UQ, one per enrollment, completion-gated) |
| `EnrollmentAttendance` | UQ(enrollmentId, sessionOn); present/absent/excused/late |
| `ParticipantSkill` / `ParticipantAssessment` / `ParticipantFollowUp` | skills (level basic/intermediate/advanced); assessments entry/midterm/final/practical with score/result; follow-ups open/done |
| `ProductionWorkshop` | workshopNo `WSH-####`, supervisor, capacity, active/inactive |
| `WorkOrder` | workOrderNo `WO-1405-####`; targetQty/producedQty; 6-status lifecycle incl. `quality_hold`; materialCostToman/otherCostToman (unit cost derived at finished-goods registration) |
| `ProductionTask` | taskNo `PTK-1405-####`; producer + quantity + instructions; status assigned/in_progress/submitted/approved/rejected/cancelled; progressPercent; producer-side submit, office-side review |
| `QualityInspection` | workOrderId/taskId; result pass/fail/rework; passedQty/rejectedQty; fail/rework → `quality_hold` |
| `ProductCategory` | slug UQ; seeded with the site's 10 shop categories |
| `Product` | productNo `PRD-1405-#####`; slug/sku UQ; kind physical/handmade/made_to_order/limited_stock; priceToman/compareAtPriceToman/costToman; specsJson/imagesJson (`/uploads/products`, magic-byte sniffed)/bulkPricingJson; status draft/published/archived with **publish SoD: last editor cannot publish**; trackInventory (made_to_order ⇒ false), leadTimeDays |
| `ProductVariant` | sku UQ, priceDeltaToman; variant-level SKUs (inventory v1 stays at product level) |
| `ProductBundleComponent` | UQ(bundleProductId, componentProductId) with quantity |
| `Producer` | producerNo `PRC-####` over registry Person (usually a supported beneficiary); workshop link; portalEnabled + userId (portal account) — access = `UserRole(PRODUCER, scopeType="producer", scopeId=producer.id)`, mirroring sponsor reps |
| `RevenueSharePolicy` | policyNo `RSP-####`; scopeType global/category/product/producer; linesJson must sum to 100%; **versioned & immutable once used** — edits create version+1 and flip isActive (D-021) |
| `ProducerEntitlement` | UQ(orderItemId); producer share per sold line; snapshots basisAmountToman + percentSnapshotJson + policyId/policyVersion; status pending/approved/payable/paid/reversed/adjusted |
| `ProducerEntitlementEvent` | append-only transition history (fromStatus/toStatus/note/actor) |
| `ProducerLedgerEntry` | **append-only SIGNED ledger (D-022)**: earning(+)/payout(−)/adjustment(±)/reversal(−); statements = Σ rows; balances never overwritten |
| `ProducerPayout` | payoutNo `PYT-1405-####`; entitlementIdsJson snapshot; status pending_approval/approved/paid/cancelled; requestedById ≠ approvedById (SoD); pay writes the negative ledger entry |
| `Order` | orderNo `SO-1405-#####`; 12-state lifecycle (ORDER_WORKFLOW); address snapshot; shippingMethodId; items/shipping/total Toman; paidAt/completedAt/cancelledAt; channel public_site/office |
| `OrderItem` | product/variant snapshot (name/sku/price); producerId for entitlements; fulfillStatus for partial fulfillment; returnedQty |
| `OrderStatusHistory` | append-only fromStatus→toStatus with actor (null = system/payment callback) |
| `OrderInvoice` | invoiceNo `INV-1405-#####`, UQ orderId, auto-issued on payment |
| `ReturnRequest` | returnNo `RET-1405-####`; linesJson [{orderItemId, qty}]; requested→approved→received→refunded (or rejected); refund via gatewayReference; received posts `sale_return` movements; refund reverses entitlements |
| `ShippingMethod` | code UQ; provider manual/post/tipax/other (D-024 seam); base/perKg cost + freeOverToman |
| `Shipment` / `ShipmentEvent` | shipmentNo `SHP-1405-####`; trackingNumber/carrierCode; status created/label_printed/in_transit/delivered/failed/returned; events append-only; delivery mirrors onto the order lifecycle |
| `Warehouse` / `StorageLocation` | warehouse code UQ; optional storage locations |
| `InventoryItem` | sku UQ; kind raw_material/finished_good; unitCostToman (moving average); reorderPoint; links productId/variantId |
| `InventoryBalance` | UQ(itemId, warehouseId); qtyOnHand + qtyReserved — **transactionally-maintained aggregate, never the source of truth** (D-023) |
| `StockMovement` | append-only: signed qty + balanceAfter; movementType receipt/issue/transfer_in/transfer_out/adjustment/sale/sale_return/production_consumption/production_output; refType/refId |
| `StockOperation` / `StockOperationLine` | office ops STO-1405-##### (receipt/issue/transfer/adjustment) that fan out into movements |
| `StockReservation` | per order line; status active/consumed/released; expiresAt = payment TTL; atomic conditional update guards the promise |

**Integrity rules (owner STAGE 4):** percentages are never hardcoded (D-021); producer
balances are never overwritten (D-022); negative stock impossible unless
`inventory.allow_negative_stock=true` (D-023); an order becomes `paid` only through the
verified gateway callback (D-018/D-020).

## 13. Physical Schema — M006 (Stage 5, implemented)

> Migration set `m006_finance`. STAGE 5 scope: double-entry accounting core, chart of
> accounts, accounting periods, financial transactions with approval workflow, support
> disbursements, bank reconciliation, transparency publication pipeline, audit findings.
> Rules per D-025…D-029. All monetary columns are **integer Toman minor units** — no
> floats anywhere in the financial domain.

**New models (13):**

| Model | Notes |
|---|---|
| `FinanceAccount` | chart-of-accounts node; code UQ ("1000", "2101"… hierarchical prefixes), nameFa, classification `asset\|liability\|equity\|income\|expense`, normalSide debit/credit, kind (bank/cash/gateway_clearing/restricted_fund/unrestricted_net_asset/donation_income/sales_revenue/expense_program/expense_admin/producer_payable/cost_of_goods), parentAccountId (self-relation tree), `isPostable` leaves only, optional bankAccountId link, soft delete |
| `AccountingPeriod` | nameFa UQ («سال مالی ۱۴۰۵»), startDate/endDate, status open/closing/closed, closedBy/At; **overlap rejected (409)**; posting into a closed period refused |
| `FinancialTransaction` | txnNo `FTX-1405-#####` UQ; kind income/expense/transfer/refund/adjustment/payment/disbursement; `postingKind` for bridge postings (donation_income/order_revenue/donation_refund/producer_accrual/producer_payout/disbursement/manual) with **UQ(refType, refId, postingKind) idempotency**; refType/refId/refNo traceability snapshot; amountToman Int; currency IRT; source/destination labels; category; status `draft → pending_approval → approved\|rejected → posted → reversed`; approvedBy/postedBy/rejectedReason; `reversedByTxnId` UQ (mirror-reversal link — originals immutable, D-025); bankStatementLineId; periodId |
| `LedgerEntry` | append-only double-entry line; UQ-free; debitToman XOR creditToman > 0; Σdebit = Σcredit enforced per transaction in `postOnce`; memo; (accountId, createdAt) index for statement queries |
| `TransactionApproval` | per approval level: level, decision approved/rejected, approverUserId, note — append-only sign history (SoD guards in service: creator ≠ approver, no double-signing) |
| `TransactionEvent` | append-only status history fromStatus → toStatus with actor + note (full audit trail of a transaction) |
| `FinanceDocument` | supporting documents per transaction; private storagePath (never public URL), sniffed mimeType, sizeBytes, sha256 checksum |
| `BankAccount` | labelFa, bankName, `accountNumberMasked` («***4321» — full number never stored), masked sheba, branchName, openingBalanceToman, status; accountId UQ → linked bank/cash `FinanceAccount` |
| `BankStatementImport` | importNo `BSI-1405-####` UQ; period range, fileName + sha256 checksum (dedupe per account), rowCount/matchedCount/ignoredCount, format csv/ofx/xlsx (csv implemented) |
| `BankStatementLine` | one imported bank transaction; UQ(bankAccountId, lineNo, importId); direction in/out with positive amountToman; referenceNo, externalId (bank identifier); status unmatched/matched/ignored — **unmatched is a working state, never auto-invalid**; matchRule manual/amount_date/reference/bank_id; matchedTxnId → FinancialTransaction («StmtMatch»), matchedBy/At audit |
| `SupportDisbursement` | disbursementNo `DSB-1405-####` UQ; caseId + optional approved assistanceId; installmentNo/installmentCount + scheduledDate (installment support); payeePersonId + payeeNameSnapshot; paymentMethod bank_transfer/cash/pos; bankAccountId, referenceNo, receiptNo; amountToman Int; status pending_approval → approved → paid (failed/cancelled/reversed terminal); txnId → posted ledger transaction; approvedById ≠ createdById ≠ paidById (SoD); `reversalOfId` UQ; **Σ(pending+approved+paid) ≤ approved assistance balance enforced transactionally** |
| `TransparencySnapshot` | snapshotNo `TRS-1405-##` UQ; titleFa, periodStart/End, scopeJson (module flags), dataJson (aggregate payload — the only thing the public module reads), validationJson (privacy scan + ledger-balance results); one-way status draft → validated → reviewed → approved → published → archived (previous publication auto-archived = version retention); version; created/validated/reviewed/approvedBy + timestamps (SoD: creator barred from review/approve/publish; approver barred from publish) |
| `AuditFinding` | findingNo `AFD-1405-##` UQ; severity low/medium/high; subjectType (FinancialTransaction/SupportDisbursement/BankStatementLine/ReconciliationBatch/TransparencySnapshot/General) + subjectId/refNo; titleFa/detailFa; status open → acknowledged → resolved → closed; createdById (auditor), respondedById + responseNote, closedById/At — the auditor portal's only writable artifact |

**Integrity rules (owner STAGE 5):** integer minor units everywhere (D-025); posted
originals immutable, reversal = new mirror transaction; bridge postings idempotent per
(refType, refId, postingKind); approvals are data-driven with creator ≠ approver (D-026);
disbursements cannot exceed the approved assistance balance (D-027); unmatched bank lines
stay open (D-028); the public transparency surface reads only published snapshot
payloads that passed the privacy scanner (D-029). Verified by `stage5_verify.mjs`
(127 checks, incl. the published statement identity A = L + E + (I − X)) and
`tests/unit/stage5.test.ts` (38 tests).

---

## §14 Stage 6 entities — Organization, HR, Tasks, Calendar, CMS, Communication, Monitoring

**Integrity notes:** task numbers `TSK-1405-####` (namespace distinct from production
`PTK-`), calendar events `EVT-1405-####`, trainings `TRN-1405-####`. Money-free module —
the only integer-Toman field is `Employee.baseSalaryToman` (P3). Append-only: 
`EmploymentHistoryEntry` and `OrgPolicy` versions (retire, never edit).

| Entity | Key constraints / semantics |
|---|---|
| `OrgLocation` | code UQ; isPrimary single-row invariant (previous primary auto-demoted); timezone default Asia/Tehran; referenced by teams/events/employees (future-branch ready, D-030 — NO multi-tenancy) |
| `Team` | code UQ; departmentId + locationId (optional), leadUserId |
| `JobPosition` | code UQ; level lookup (executive/manager/supervisor/staff/volunteer), family lookup |
| `OrgPolicy` | code+version (append-only); status draft/active/retired; new version retires the previous active with `effectiveTo` |
| `Employee` | userId UQ (1:1 office account), personId → registry; positionId/departmentId/locationId; managerId self-relation (manager ≠ self); employmentType + status lifecycle probation/active/on_leave/suspended/terminated/resigned; contract kind/window; **`baseSalaryToman` P3** — masked without `employee.salary.view`, every unmasked read audited |
| `EmployeeDocument` | private storagePath (never public URL), sniffed mime, checksum |
| `EmployeeSkill` | UQ(employeeId, skill), level basic…expert |
| `Training` / `TrainingParticipant` | code `TRN-1405-####` UQ; capacity guard + duplicate-enrollment 409; participant status enrolled/attended/completed/absent |
| `EmploymentHistoryEntry` | append-only kind hired/promotion/transfer/department_change/status_change/salary_change/contract/termination; **salary values never persisted** (kind only, «***») |
| `Task` | taskNo `TSK-1405-####` UQ; priority low/normal/high/urgent; status `todo → in_progress ⇄ blocked → done/cancelled` (TASK_FLOW map, done/cancelled terminal); assignee/creator/escalation-target actor rule (or `task.close`); escalationLevel ≤ configured max; relatedEntityType/Id/Label → SupportCase/FinancialTransaction/Order/Campaign/Program/Internal |
| `TaskComment` / `TaskAttachment` / `TaskReminder` | comments notify creator+assignee (not self); attachments private storage; reminders run via `task_reminders` runner (sentAt marks delivery) |
| `CalendarEvent` | eventNo `EVT-1405-####` UQ; kinds meeting/appointment/beneficiary_visit/follow_up/campaign/production/reminder/internal; startAt/endAt/allDay; recurrence none/daily/weekly/monthly with recurrenceUntil (≤90 occurrences expanded at create); relatedEntityType/Id |
| `CalendarAttendee` | UQ(eventId, userId); response pending/accepted/declined (own RSVP only) |
| `ContentPage` | slug UQ (Persian-safe slugify, «??? » → generated); kinds page/article/news/success_story; status `draft → in_review → approved → scheduled → published → archived` (CONTENT_FLOW; published→archived only); SoD: author/lastEditor cannot approve or publish (D-031); scheduledPublishAt (immediate when null); SEO title/description/keywords; version+1 per edit (published edit → draft) |
| `Faq` / `Banner` / `Testimonial` | FAQs active+sortOrder; banners placement windows (startsAt/endsAt); testimonials pending/approved/published/rejected with reviewer |
| `NavMenu` / `NavMenuItem` | key UQ (public_main/public_footer); items ordered, active-only on public read |
| `MessageTemplate` | code UQ dotted (`donation.success.sms`); channel sms/email/in_app; subject/body patterns with `{{placeholders}}` (dedup-extracted); version+1 per edit |
| `Announcement` | audience all/department/role + ref; status draft → published (fan-out) → archived; pinned = high priority |
| `OutboundMessage` (+Stage 6 columns) | status scheduled/queued/sent/failed; priority; scheduledFor (dispatch runner promotes due rows); templateCode snapshot; providerMessageId; attempts counter — full delivery tracking |
| `UserNotificationPreference` | userId UQ; per-event-kind channel matrix overriding `notifications.defaults` (in-app never muted) |
| `JobRun` | jobKind (recurring_charges/message_dispatch/task_escalation/task_reminders/cms_sweep/ledger_sync/campaign_sweep); status running → success/failed; resultJson/error; triggeredBy (user id or system) |
| `BackupLog` | ops-recorded executions (db_full/db_incremental/files_full); storage label, size, checksum, status — makes off-app backups auditable |
| `UserDashboardPrefs` | userId UQ; ordered widget keys — filtered through permission entitlement on write AND read (D-034) |

**Notification model evolution:** `Notification` gained `priority` (normal/high/urgent),
`eventKind` and `deliveryMessageId` (OutboundMessage linkage for email/sms channels);
`OutboundMessage` gained scheduled/priority/template/provider columns. Old indexes kept;
new `(status, scheduledFor)` and `eventKind` indexes.

## Stage 7 data-model changes (hardening + integrity)

| Change | Detail |
|---|---|
| `PaymentTransaction` | + `@@index([status, expiresAt])` — expiry sweep now index-backed on the hottest public poll path |
| `CalendarAttendee` | + `@@index([userId])` — "my events" attendee filter |
| `EmpowermentProgram` | + `collectedAmountToman Int @default(0)` — Σ program-targeted allocations, recomputed by `recomputeProgramCollected` (kept consistent like the case mirror) |
| `DonationAllocation.program` | FK relation to `EmpowermentProgram` now enforced at DB level (+ `@@index([programId])`) — program-targeted allocations are no longer service-rejected placeholders |
| `Donation.programId` | office-recorded `type:"program"` gifts persist it; verification auto-allocates the full eligible amount to the program |
| Transactionality | settlement chains now atomic: donation verify + receipt + auto-allocation in ONE interactive transaction (audit rows ride the same connection via the `audit()` client param); case/beneficiary status transition + history atomically; producer entitlement + append-only ledger row + event atomically (S7-I1) |
| Audit | `audit(input, client?)` accepts a transaction client — audits inside settlement transactions no longer block on the SQLite write lock |
