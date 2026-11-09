# DOMAIN GLOSSARY — Noor Ehsan Fatemi Charity Management System

> Binding terminology and language rules. Applies to code, database, API, UI, and documents.
> Persian UI terms are the product language; English terms are the engineering language.

## 1. Core Terminology (binding)

| Concept | Persian UI (product) | English code/DB/API |
|---|---|---|
| Foundation | موسسه خیریه نور احسان فاطمی | Foundation |
| Admin panel | پنل سازمانی | Internal Portal (`/office`) |
| Public portal | پرتال عمومی / حساب کاربری | Public Portal (`/login`, `/account`) |
| Beneficiary | همراه نور (never مددجو) | `Beneficiary` |
| Beneficiary record | پرونده همراه نور | Beneficiary record |
| Support case | پرونده حمایتی | `SupportCase` |
| Donor | خیر | `Donor` |
| Corporate sponsor | حامی سازمانی | `CorporateSponsor` / sponsor (organization kind) |
| Donation | کمک مالی | `Donation` |
| Recurring donation | کمک ماهانه / حامی‌گری ماهانه | `RecurringDonation` / pledge |
| Empowerment program | برنامه توانمندسازی | `EmpowermentProgram` |
| Product creator | تولیدکننده | `Producer` |
| Product | محصول دست‌ساز | `Product` |
| Order | سفارش | `Order` |
| Inventory | انبار / موجودی | `Inventory` |
| Financial ledger | دفتر مالی | `Ledger` (immutable entries) |
| Sadaqah | صدقه | `Sadaqah` (donation kind) |
| Fitriyah | فطریه | `Fitriyah` (donation kind) |
| Kaffarah | کفاره | `Kaffarah` (donation kind) |
| Money box (Sadaqah box) | قلک صدقه | `MoneyBox` |
| Skill-based volunteering | کمک تخصصی | `SkillContribution` (help request kind) |
| In-kind donation | اهدای کالا | `InKindDonation` |
| Help request (v1.2.0 forms) | روش‌های کمک | `HelpRequest` |
| Audit log | سجل تغییرات | `AuditLog` |
| Transparency report | گزارش شفافیت | `TransparencyReport` |
| Campaign | کمپین | `Campaign` |
| Sponsorship agreement | قرارداد حمایتی سازمانی | `SponsorshipAgreement` |
| Organizational expense | هزینه سازمانی | `Expense` |
| Reconciliation | مغایرت‌گیری | `Reconciliation` |
| Stocktake | انبارگردانی | `Stocktake` |
| Announcement | اطلاعیه | `Announcement` |
| Donor review | دیدگاه خیر | `DonorReview` |
| Contact message | پیام تماس | `ContactMessage` |

Sensitive-language policy: `همراه نور` everywhere in Persian UI instead of `مددجو`; no
stigmatizing wording in any user-facing text (see PROJECT_MASTER_SPEC §3).

## 2. Language Rules

- UI: Persian by default, RTL layout. Localization-ready (next-intl available).
- Code identifiers, comments, commit messages, logs, API docs, technical error messages:
  English.
- Persian digits (۰-۹) are display-only; internally always store ASCII.

## 3. Date & Time Rules

- Internal storage: UTC, Gregorian, ISO-8601.
- Persian UI presentation: Jalali (Solar Hijri) calendar, e.g. «۱۴۰۴/۰۸/۱۸».
- The active timezone is a configuration value (default: `Asia/Tehran`).

## 4. Currency Rules

- Base storage unit: **integer Toman** (`amountToman Int`), no floats.
- Display currency is configurable: Toman (default) or Rial (= Toman × 10, exact, never
  approximated). All conversions happen only at the display layer.
- Money is always integer + currency code; never store formatted strings.

## 5. The Five Help Methods (from public website v1.2.0)

These existing public-site concepts become first-class platform entities:

1. **کمک تخصصی / SkillContribution** — user registers a professional skill (doctor, carpenter,
   teacher, …) plus frequency/period of free service.
2. **اهدای کالا / InKindDonation** — goods donation (clothing, home appliances, electronics…)
   with item list, condition, and delivery method (pickup / post / in person).
3. **صدقه / Sadaqah** — donation kind with intent (نیّت), one-off or recurring
   (daily/weekly/monthly).
4. **فطریه و کفاره / Fitriyah & Kaffarah** — computed per head-count / missed-fast days,
   editable amount, «طبق نظر مرجع تقلید» advisory.
5. **قلک صدقه / MoneyBox** — physical box request; lifecycle: request → saving → announce →
   collection by the foundation.

## 6. Business Domain Map (14 domains → modules)

| # | Domain (English) | Persian | Target module |
|---|---|---|---|
| 1 | Beneficiary management | مدیریت همراهان نور | `beneficiaries` |
| 2 | Support cases & assistance | پرونده‌های حمایتی | `cases` |
| 3 | Donors (individual, recurring) | خیرین | `donors` |
| 4 | Corporate sponsors | حامیان سازمانی | `sponsors` (in `donors`) |
| 5 | Fundraising campaigns | کمپین‌های جمع‌آوری کمک | `campaigns` |
| 6 | Donation collection & allocation | دریافت و تخصیص کمک‌ها | `donations` |
| 7 | Empowerment programs | برنامه‌های توانمندسازی | `empowerment` |
| 8 | Beneficiary-produced products | محصولات تولیدکنندگان | `catalog` |
| 9 | E-commerce & orders | فروشگاه و سفارش‌ها | `orders` |
| 10 | Inventory & production | انبار و تولید | `inventory` |
| 11 | Financial accounting & transparency | حسابداری و شفافیت مالی | `finance` |
| 12 | Organization & employees | سازمان و کارکنان | `org` (HR) |
| 13 | Public relations & communication | روابط عمومی و ارتباطات | `communication` |
| 14 | Reports & analytics | گزارش‌ها و تحلیل | `analytics` |

## 7. Foundation Canonical Data (from live website footer — single source of truth)

- **Name:** موسسه خیریه نور احسان فاطمی
- **License claim (site meta):** مجوز رسمی وزارت کشور — «کمک شما امانت ماست»
- **Phone/WhatsApp:** ۰۹۳۸۲۲۱۲۱۹۷ (`+98 938 221 2197`)
- **Email:** info@noorehsanfatemi.org
- **Address:** تهران، خیابان کریم‌خان زند، خیابان خردمند شمالی، پلاک ۲۴، طبقه سوم
- **Working hours:** شنبه تا پنجشنبه، ۸ صبح تا ۵ عصر
- **Brand:** teal `#0f766e` (primary), amber `#92400e` (accent), Vazirmatn font (local woff2),
  RTL, rounded-2xl cards (see TECHNICAL_ASSESSMENT §5)

## Stage 4 additions

| Term | FA | Definition |
|---|---|---|
| Empowerment Program | برنامه توانمندسازی | Skill/economic-independence program for beneficiaries in 7 categories (آموزش حرفه‌ای، صنایع دستی، تولید خانگی، اشتغال، کارآفرینی، حمایت تجهیزی، توسعه کسب‌وکار). |
| Enrollment | ثبت‌نام برنامه | A beneficiary's participation record with attendance, skills, assessments, certificate and employment outcome. |
| Production Workshop | کارگاه تولید | Physical workshop where supported beneficiaries produce goods. |
| Work Order | دستور کار | Planned production run for a product with target quantity, tasks, QC and costs. |
| Production Task | تکلیف تولید | A unit of work assigned to one producer with instructions and review workflow. |
| Producer (همراه تولیدگر) | تولیدگر | A beneficiary with production capability; revenue-share recipient; optional scoped portal account. |
| Product | محصول | Catalog item (physical / handmade / made-to-order / limited-stock) with SKU, price, images and publication status. |
| Variant / Bundle | تنوع / بسته محصول | Alternative SKU of a product / product composed of component products. |
| Revenue-Share Policy | سیاست سهیم‌سازی | Versioned percentage split (producer/foundation/production expense/other) resolved per product; sales snapshot it. |
| Producer Entitlement | سهم تولیدگر | Per-line producer earning with lifecycle pending→approved→payable→paid (reversed/adjusted on refunds). |
| Producer Ledger | دفتر درآمد تولیدگر | Append-only signed ledger (earning/payout/adjustment/reversal) — balances are Σ rows, never overwritten. |
| Payout | تسویه | Approved batch payment of payable earnings to a producer (creator ≠ approver). |
| Order | سفارش | Customer purchase with the 12-state lifecycle from pending_payment to completed/refunded. |
| Reservation | رزرو موجودی | Atomic stock hold during the payment window; consumed at shipment, released on cancel/expiry. |
| Stock Movement | گردش انبار | Append-only inventory ledger row (receipt/issue/transfer/adjustment/sale/sale_return/production). |
| Shipment | مرسوله | Carrier dispatch with tracking number; status mirrors onto the order lifecycle. |
| Return Request | درخواست مرجوعی | Customer-initiated return: requested→approved→received (restock)→refunded (earning reversal). |
| Invoice | فاکتور | Auto-issued order invoice `INV-1405-#####` on payment verification. |
| Storefront | فروشگاه | The real shop at `/shop` integrated with the public site (replaces the simulated mirror section). |


---

## Stage 6 terms

| Term | FA | Definition |
|---|---|---|
| OrgLocation | نقطهٔ حضور | Branch/operational site; single foundation, multi-location ready (D-030) |
| Team | تیم | Cross-functional group inside a department (+location, +lead) |
| JobPosition | پست سازمانی | Titled position with level/family; assigned on the employee record |
| OrgPolicy | مقررهٔ سازمانی | Versioned policy document; new version retires the previous |
| Employee | پروندهٔ پرسنلی | HR master over the office account; separate from public profiles; salary P3 |
| EmploymentHistoryEntry | سابقهٔ اشتغال | Append-only HR lifecycle events (salary values never stored) |
| Task | وظیفه | Reusable internal task linked to any business entity (`TSK-…`), with escalation |
| CalendarEvent | رویداد تقویم | Meetings/visits/schedules with recurrence and Jalali presentation |
| ContentPage | صفحهٔ محتوا | CMS page/article/news/success story with the 6-step publish workflow (D-031) |
| MessageTemplate | قالب پیام | Reusable SMS/email/in-app pattern with `{{placeholders}}` |
| Announcement | اطلاعیهٔ داخلی | Internal broadcast to all/department/role audiences |
| OutboundMessage | پیام خروجی | Delivery-tracked SMS/email record (scheduled/queued/sent/failed) |
| JobRun | اجرای پیش‌کار | Background runner execution record (actor, status, result) |
| BackupLog | سجل پشتیبان | Ops-recorded backup executions for auditability |
| Widget entitlement | حق ابزارک | Permission-filtered dashboard widget availability (D-034) |
