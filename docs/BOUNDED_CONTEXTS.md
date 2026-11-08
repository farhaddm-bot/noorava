# BOUNDED CONTEXTS — Domain Architecture

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Authoritative
> decomposition of the platform into 20 bounded contexts. Entities named here are defined
> formally in `DATA_MODEL.md`; permissions referenced here are defined in `RBAC_MATRIX.md`.
>
> **Global rules.** (a) A context owns its tables exclusively — no other context writes them
> directly; cross-context access only via the owning context's service API. (b) References
> between contexts are by ID, never by ORM-level cross-module table joins in business code.
> (c) Money moves only through **Finance**; time is UTC; UI terms per `DOMAIN_GLOSSARY.md`.
> (d) Every mutating operation emits an `AuditLog` event (context **19** consumes).

## 0. Context Map (Mermaid)

```mermaid
flowchart LR
  subgraph Platform["PLATFORM — cross-cutting"]
    IAM[1 Identity & Access]
    AUD[19 Audit & Compliance]
    CFG[20 System Configuration]
  end

  subgraph PeopleWelfare["PEOPLE & WELFARE"]
    PPL[2 People & Relationships]
    BEN[3 Beneficiary Mgmt]
    CAS[4 Support Cases]
  end

  subgraph Fundraising["FUNDRAISING"]
    DON[5 Donations]
    CAMP[6 Campaigns]
    SPO[7 Corporate Sponsorship]
  end

  subgraph Livelihood["LIVELIHOOD & COMMERCE"]
    EMP[8 Empowerment Programs]
    CAT[9 Product & Catalog]
    PRD[10 Production]
    ECO[11 E-commerce]
    INV[12 Inventory]
    FUL[13 Order Fulfillment]
  end

  subgraph MoneyTrust["MONEY & TRUST"]
    FIN[14 Finance & Accounting]
    RPT[15 Reporting & Transparency]
  end

  subgraph OrgComm["ORGANIZATION & CONTENT"]
    ORG[16 Organization & HR]
    NCM[17 Notifications & Communication]
    CNT[18 Content Management]
  end

  PPL --> IAM
  BEN --> PPL
  CAS --> BEN
  CAS --> FIN
  DON --> PPL
  DON --> FIN
  CAMP --> DON
  SPO --> PPL
  SPO --> DON
  EMP --> BEN
  CAT --> BEN
  PRD --> INV
  PRD --> CAT
  ECO --> CAT
  ECO --> INV
  ECO --> FIN
  FUL --> ECO
  FUL --> INV
  RPT -.read models.-> CAS & DON & FIN & ECO & INV
  ORG --> PPL
  ORG --> IAM
  NCM --> CNT
  NCM --> IAM
  CNT --> IAM
  AUD -.events from all.-> Platform
  CFG -.settings to all.-> Platform
```

---

## 1. Identity and Access Management (IAM)

**Responsibilities.** Owns user accounts, authentication credentials, portal-scoped
sessions, the role/permission registry and its assignments, staff membership gating, and
authorization enforcement primitives (`requirePermission()`). Implements the dual-portal
model (SPEC §4–§6): one identity, separate public/office session boundaries.

**Entities.** `User`, `Credential`, `Session`, `Role`, `Permission`, `RolePermission`,
`UserRole`, `StaffMembership`.

**Dependencies.** None (root context). Consumed by all.

**Boundaries.** Does NOT own business roles (Donor/Beneficiary/Employee — those are
role-entities of contexts 2/3/16). Never stores business data. Publishes: `currentActor()`,
`requirePermission(p, scope?)`, session lifecycle events to Audit.

## 2. People and Relationships

**Responsibilities.** Single source of personal data for any human or organization that
relates to the foundation: the shared `Person` profile (one person = one record regardless
of roles), `Donor` profiles (individual, with giving summary), `CorporateSponsor`
organizations and their representative links. Implements the multi-role identity model
(SPEC §5): donor + customer + beneficiary + representative without duplicate accounts.

**Entities.** `Person`, `Donor`, `CorporateSponsor`, `SponsorRepresentative`,
`PersonMergeLog` (deduplication audit).

**Dependencies.** IAM (account linking `Person.userId`).

**Boundaries.** Does NOT interpret roles' business meaning (giving belongs to 5, casework
to 4, employment to 16). Sensitive PII owner — publishes privacy-filtered views only
(see `SECURITY_ARCHITECTURE.md` §5 classification).

## 3. Beneficiary Management

**Responsibilities.** Lifecycle of همراهان نور: registration/intake, family composition,
documents, status history (active/suspended/archived), confidentiality rules (never «مددجو»),
public anonymized case-story exposure for the website.

**Entities.** `Beneficiary` (extends `Person`), `FamilyMember`, `BeneficiaryDocument`,
`BeneficiaryStatusHistory`.

**Dependencies.** People (Person), IAM (field-level access).

**Boundaries.** Does NOT decide aid (that is 4) or employability (that is 8). Publishes
anonymized story view to Content/website. Documents are private-storage only.

## 4. Support Case Management

**Responsibilities.** The پرونده حمایتی lifecycle: intake → assessment → approval →
active → closed; assignment of social workers; multi-level approvals; assistance granted
(funds/goods/services); case timeline.

**Entities.** `SupportCase`, `CaseAssessment`, `CaseAssignment`, `CaseApproval`,
`Assistance`, `CaseDocument`.

**Dependencies.** Beneficiary (subject), IAM (staff assignment), Finance (disbursement
posts ledger entries), Inventory (in-kind assistance goods).

**Boundaries.** Does NOT own money movement — requests it from 14. Never hard-deletes
approved cases; corrections via annotated reversal workflow.

## 5. Donation Management

**Responsibilities.** All inbound giving: one-off and recurring financial donations with
kinds (general, sadaqah, fitriyah, kaffarah, campaign-earmarked, case-directed), the five
public help-request types from the website (skill, in-kind, sadaqah, fitriyah/kaffarah,
money-box) as first-class requests with an office work queue, receipts, and allocation of
donations to cases/campaigns.

**Entities.** `Donation`, `RecurringDonation` (pledge), `DonationAllocation`, `HelpRequest`
(kind-discriminated), `DonationReceipt`, `MoneyBoxRequest`.

**Dependencies.** People (Donor), Finance (payment verification + ledger posting),
Campaigns/Cases (allocation targets).

**Boundaries.** Money recording is idempotent by key; ledger writing delegated to 14.
Does NOT run campaigns (6) or sponsor agreements (7).

## 6. Campaign Management

**Responsibilities.** Fundraising campaigns (e.g. رمضان، عید، سرپناه): definition, goal
amount and deadline, public progress, campaign-page content link, earmarked-donation
aggregation.

**Entities.** `Campaign`, `CampaignUpdate` (news posts), progress computed from
`DonationAllocation`.

**Dependencies.** Donations (allocation read), Content (page publishing), Reporting.

**Boundaries.** Never holds money; progress is a read-model. Does not edit donations.

## 7. Corporate Sponsorship

**Responsibilities.** Institutional partnerships: sponsorship agreements (scope, benefits,
period, committed amount), installment plans, sponsor-of-record reporting, representative
management.

**Entities.** `SponsorshipAgreement`, `SponsorshipInstallment`, `SponsorBenefit`.

**Dependencies.** People (CorporateSponsor), Donations (installments realized as tagged
donations), Finance.

**Boundaries.** Agreements ≠ money; each installment materializes as a `Donation` with
sponsorship source tag. Does not manage individual donors.

## 8. Empowerment Programs

**Responsibilities.** Social-empowerment and employment programs (training, workshops,
job placement): program catalog, enrollment of همراهان نور, attendance/outcomes, exit
criteria, program-to-producer pipeline (graduates may become Producers).

**Entities.** `EmpowermentProgram`, `ProgramEnrollment`, `ProgramAttendance`,
`ProgramOutcome`.

**Dependencies.** Beneficiary (participants), Org (instructors/staff), Cases (optional
funding link), Catalog (producer conversion).

**Boundaries.** Does not run production batches (10) — hands graduates over.

## 9. Product and Catalog Management

**Responsibilities.** The sellable catalog: producers (همراه نور craftsmen), products with
categories/images/stories, pricing (integer Toman), publish workflow (draft → review →
published) with producer revenue-share policy (FAQ: «سهم همراه نور از فروش»).

**Entities.** `Producer`, `Product`, `ProductCategory`, `ProductImage`, `ProductPublishLog`.

**Dependencies.** Beneficiary (Producer link), Inventory (stock read-model per product),
Config (currency display).

**Boundaries.** Does not touch stock quantities (12) or orders (11). Public storefront
reads published products only.

## 10. Production Management

**Responsibilities.** Workshop production: batches, materials consumption (from inventory),
finished-goods receipt (into inventory), producer work attribution, unit costing.

**Entities.** `ProductionBatch`, `ProductionBatchLine`, `MaterialConsumption`.

**Dependencies.** Inventory (materials + finished goods), Catalog (product being made),
Empowerment (worker attribution).

**Boundaries.** Append-only movements through 12 exclusively; no direct stock writes.

## 11. E-commerce

**Responsibilities.** Customer selling: cart, checkout, orders and items, order status
history, pricing consistency, customer-facing order queries. Server owns the cart (the
site's client cart is a UX shim).

**Entities.** `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderStatusHistory`.

**Dependencies.** Catalog (products/prices), Inventory (reservation/deduction), Finance
(payment), People/User (customer).

**Boundaries.** Checkout is transaction-safe (reserve → pay → deduct). Shipping is 13's
job. Money verified server-side only; idempotent by `Idempotency-Key`.

## 12. Inventory

**Responsibilities.** Single stock truth: items, per-warehouse balances, append-only
movements (receipt/issue/adjust/transfer/reserve/release), stocktake adjustments with
reasons, low-stock thresholds.

**Entities.** `Warehouse`, `InventoryItem`, `InventoryMovement`, `StockReservation`,
`StockAdjustment` (as movement kind).

**Dependencies.** None owns above it; serves 9/10/11/13.

**Boundaries.** The ONLY writer of balances; every balance change = one movement row.
`inventory.adjust` permission required for corrections. History immutable.

## 13. Order Fulfillment

**Responsibilities.** Post-payment execution: picking/packing tasks, shipments and
tracking, delivery methods, returns (RMA) with re-stock or write-off, customer shipping
notifications.

**Entities.** `Shipment`, `ShipmentItem`, `ReturnRequest`, `ReturnLine`.

**Dependencies.** E-commerce (Order), Inventory (issue/re-stock), Communication
(customer updates).

**Boundaries.** Cannot alter orders or payments; returns post inventory movements and
(when refunded) finance reversals via 14.

## 14. Finance and Accounting

**Responsibilities.** The only ledger writer: chart of accounts, immutable `LedgerEntry`
(unique `transactionId`), reversals instead of edits, payment transactions with gateway
adapter + idempotency, organizational expenses with approval workflow, reconciliation
batches, fiscal reporting inputs. Public transparency numbers originate here.

**Entities.** `LedgerAccount`, `LedgerEntry`, `ReversalEntry`, `PaymentTransaction`,
`Expense`, `ExpenseApproval`, `ReconciliationBatch`.

**Dependencies.** IAM (approvals separation), gateway adapters. Consumed by 4/5/7/11/13.

**Boundaries.** No business context writes ledger rows directly — they call Finance
services (`postDonation`, `postAssistance`, `postSale`, `postRefund`). Creator ≠ approver
enforced at schema level.

## 15. Reporting and Transparency

**Responsibilities.** Read-only analytics over all contexts: KPI dashboards, report
definitions, generated report artifacts (CSV/PDF), the public transparency snapshot
(allocation percentages, annual report) that replaces the site's frozen charts.

**Entities.** `ReportDefinition`, `GeneratedReport`, `TransparencySnapshot`.

**Dependencies.** Read models of 3–14. Nothing may call it to mutate source data.

**Boundaries.** Never a system of record. Exports gated by `*.export` permissions;
public snapshot only exposes non-sensitive aggregates (SPEC §9).

## 16. Organization and Human Resources

**Responsibilities.** Departments, positions, employees and employment history; links
employees to `StaffMembership` (IAM) so org structure can scope authorizations; simple
org chart.

**Entities.** `Department`, `Position`, `Employee`, `EmploymentHistory`.

**Dependencies.** People (Person), IAM (StaffMembership ↔ Employee binding).

**Boundaries.** Payroll is OUT of scope until a decision says otherwise (OPEN_DECISIONS
OD-09). Does not grant permissions — only proposes org scoping to IAM.

## 17. Notifications and Communication

**Responsibilities.** In-app notification center (read states), templates (Persian),
channel dispatch (in-app now; email/SMS adapters when a provider is decided), contact
message inbox from the website, announcements distribution.

**Entities.** `Notification`, `NotificationTemplate`, `ContactMessage`, `DispatchLog`.

**Dependencies.** IAM/User (recipients), Content (announcement source).

**Boundaries.** Does not author content (18); delivery is best-effort with audit; never
ships sensitive P3 payload in notification bodies.

## 18. Content Management

**Responsibilities.** Public-site content after absorption: pages, FAQ entries, hero
slides, announcements, donor-review moderation, campaign page bodies, media assets
(brand-consistent, RTL).

**Entities.** `ContentPage`, `FaqEntry`, `Announcement`, `MediaAsset`, `ReviewModeration`
(donor reviews).

**Dependencies.** IAM (authoring permissions), Notifications (publish events), Reporting
(transparency numbers stay in 15 and are referenced).

**Boundaries.** Never invents business data (cases/products come from their contexts);
publish workflow: draft → review → published with audit.

## 19. Audit and Compliance

**Responsibilities.** Append-only `AuditLog` for every guarded mutation (actor, action,
entity, before/after, requestId, IP), audit query UI (`audit.view`), retention policy,
privacy-charter compliance checks (the site's «آیین‌نامهٔ حریم خصوصی» becomes enforceable
policy), data-export audit.

**Entities.** `AuditLog`, `RetentionPolicy`, `DataRequest` (subject access/deletion).

**Dependencies.** Receives events from every context; nobody writes audit rows directly
except via the audit emitter.

**Boundaries.** Records are immutable — even Super Admin cannot edit/delete (enforced by
DB triggers/service design). Query results respect P3 masking.

## 20. System Configuration

**Responsibilities.** Typed settings (`key/value` with JSON value), feature flags,
currency & timezone configuration (Toman default, Rial display option; `Asia/Tehran`),
lookup/enumeration values (case categories, donation kinds, product categories),
maintenance mode.

**Entities.** `SystemSetting`, `FeatureFlag`, `LookupValue`.

**Dependencies.** None; consumed by all via `lib/config` cache.

**Boundaries.** Changes require `system.settings.manage`; every change audited; values
validated against typed schemas.

---

## Dependency Rules (binding)

1. **Left-to-right only:** Platform → People/Welfare → Fundraising/Livelihood → Finance;
   Reporting reads, never writes. A context may not import a higher-numbered context's
   service if that would create a cycle (the map above is acyclic).
2. **Money choke-point:** any flow that changes money owed/owned ends in context 14's API.
3. **Personal data choke-point:** natural-person attributes live only in `Person` (2);
   role entities hold `personId` + role-specific fields, never duplicated PII.
4. **Stock choke-point:** only context 12 writes stock; others request movements.
5. **Public exposure:** only contexts 18 (content), 15 (transparency snapshot), and
   explicitly whitelisted queries (published products, public cases, campaign progress)
   may surface data on the public site — everything else is office-portal only.
