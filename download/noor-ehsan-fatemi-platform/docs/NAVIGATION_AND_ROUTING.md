# NAVIGATION & ROUTING SPECIFICATION

> **Status:** Stage 1 (implemented per owner's STAGE 0→1 prompts, 2026-11-09). Defines every
> route of both portals, guards, sidebar structure, breadcrumbs, and URL conventions.
> App Router route groups per `ARCHITECTURE.md` §2.1; the fast pre-filter lives in
> `src/proxy.ts` (Next 16 renamed middleware → proxy). UI labels are Persian (product
> language); routes are English (engineering language) — per `DOMAIN_GLOSSARY.md` §2.
> Shipped in Stage 2 additionally: `/office/people{,/new,/[id]}`, `/office/households{,/[id]}`,
> `/office/beneficiaries{,/new,/[id],/[id]/edit}`, `/office/cases{,/new,/[id]}`,
> `/office/reports`, `/account/beneficiary`. The office sidebar's «همراهان نور و پرونده‌ها»
> and «دفتر اشخاص» groups are now live; `/office/help-requests` remains stage 7.
> Shipped in Stage 1: `/login`, `/register`, `/forgot-password`, `/reset-password`,
> `/verify-email`, `/account{,/profile,/security,/notifications}`, `/403`,
> `/office/login`, `/office/invite/accept`, `/office`, `/office/users{,/new,/[id]}`,
> `/office/roles`, `/office/invitations`, `/office/audit`, `/office/notifications`,
> `/office/profile`, `/office/security`, `/office/{403,404}`. The remaining §3 rows are the
> locked plan for Stages 3–10 (sidebar shows them disabled with a stage chip for
> permission-holders).

## 1. URL Conventions

- Root-bound absolute paths (`/...`) — no sub-path deployment (DEPLOYMENT §3).
- Resource pages use opaque IDs where authorization matters: `/office/cases/case_01H…`;
  human codes appear only as **secondary display** (e.g. `/office/orders?orderNo=…`
  searches) and in slugs of public content: `/campaigns/ramadan-1405`.
- List routes take query params only (`?page=&sort=&filter[status]=&q=`) — no state in
  path segments beyond the resource ID.
- Trailing slashes normalized away; unknown office routes → `/office/404`; unknown public
  routes → `/404`.

## 2. Public Routes

| Route | Page | Auth | Notes |
|---|---|---|---|
| `/` | Public website (home) | — | mirror v1.2.0 until Stage 7 absorption (D-002) |
| `/login` | Public login | guest | never renders office access; staff are redirected to `/office/login` with notice |
| `/register` | Public registration | guest | donor/customer/beneficiary account kinds |
| `/account` | Portal dashboard (my summary) | public session | |
| `/account/donations` | My donations + receipts | public session | own scope |
| `/account/recurring` | My monthly sponsorship | public session | pause/cancel per RBAC §4 |
| `/account/orders` · `/account/orders/{id}` | My orders & tracking | public session | |
| `/account/help-requests` | My روش‌های کمک requests | public session | tracking timeline |
| `/account/beneficiary` | My case status (همراه نور) | public session | read-only, masked |
| `/account/sponsorship` | My organization's sponsorships | public session | SPONSOR_REP only |
| `/account/profile` · `/account/security` | Profile / password & sessions | public session | |
| `/campaigns` · `/campaigns/{slug}` | Campaign list / page | — | Stage 9+ |
| `/shop` · `/shop/{slug}` | Storefront (post-absorption) | — | Stage 7 |
| `/403` · `/404` · `/maintenance` | Error & maintenance | — | |

Public routes render in the public shell (site header/footer, brand identity).

## 3. Office Routes (internal portal)

All under `/office/**` with the office shell (sidebar + topbar). Every page re-verifies
permission server-side; sidebar entries hide without permission but hiding ≠ protection.

| Route | Persian label | Permission (view gate) | Stage |
|---|---|---|---|
| `/office/login` | ورود پنل سازمانی | guest only | 2 |
| `/office` | پیشخوان | any office session | 2 |
| `/office/beneficiaries` · `/new` · `/{id}` · `/{id}/edit` · `/{id}/documents` | همراهان نور | `beneficiary.view` | 3 |
| `/office/cases` · `/new` · `/{id}` · `/{id}/assessment` · `/{id}/approvals` · `/{id}/assistance` | پرونده‌های حمایتی | `case.view` | 3 |
| `/office/donors` · `/{id}` | خیرین | `donation.view` | 4 |
| `/office/donations` · `/new` · `/{id}` | کمک‌های مالی | `donation.view` | 4 |
| `/office/donations/reconcile` | مغایرت‌گیری | `donation.reconcile` | 4 |
| `/office/help-requests` · `/{id}` | درخواست‌های کمک (روش‌های کمک) | `helprequest.view` | 7 |
| `/office/campaigns` · `/new` · `/{id}` | کمپین‌ها | `campaign.view` | 4/9 |
| `/office/sponsorships` · `/{id}` | حامیان سازمانی | `sponsorship.view` | 4 |
| `/office/programs` · `/{id}` · `/{id}/enrollments` | برنامه‌های توانمندسازی | `program.view` | 5 |
| `/office/producers` · `/{id}` | تولیدکنندگان | `producer.view` | 5 |
| `/office/catalog` · `/products/{id}` · `/categories` | محصولات | `product.view` | 5 |
| `/office/inventory` · `/items/{id}` · `/movements` · `/stocktakes` | انبار | `inventory.view` | 5 |
| `/office/production` · `/{id}` | تولید | `production.view` | 5 |
| `/office/orders` · `/{id}` | سفارش‌ها | `order.view` | 6 |
| `/office/fulfillment` · `/shipments` · `/returns` | ارسال و مرجوعی | `shipment.view` | 6 |
| `/office/finance` · `/ledger` · `/expenses` · `/expenses/new` · `/reconciliation` · `/payments` | مالی | `ledger.view` / `finance.report.view` | 4/6 |
| `/office/reports` · `/transparency` | گزارش‌ها | `report.view` | 10 |
| `/office/org` · `/departments` · `/employees/{id}` | سازمان و کارکنان | `org.view` | 8 |
| `/office/communication` · `/contact-messages` · `/announcements` | ارتباطات | `contactmessage.view` | 9 |
| `/office/content` · `/pages/{id}` · `/faq` · `/media` · `/reviews` | محتوا | `content.view` | 7/9 |
| `/office/audit` | سجل حسابرسی | `audit.view` | 2+ |
| `/office/settings` · `/users` · `/roles` · `/configuration` | تنظیمات سازمانی | `user.manage` / `role.manage` / `system.settings.manage` | 2+ |
| `/office/403` · `/office/404` | خطا | — | 2 |

## 4. Guards (middleware + per-page server checks)

| Guard | Behavior |
|---|---|
| `officeGuard` | `/office/**` (except `/office/login`): no valid office session → redirect `/office/login?next=…`; public-session-only → `/office/403` with `PORTAL_MISMATCH` explanation |
| `publicGuard` | `/account/**`: no public session → `/login?next=…`; office-session-only → `/403` |
| `permissionGuard(page)` | page declares `requiredPermission`; missing → render `/office/403` with the Persian permission name + audit-logged deny |
| `guestOnlyGuard` | `/login`, `/register`, `/office/login`: authenticated users redirect to their portal home |
| `maintenanceGuard` | feature-flag `maintenance_mode` → `/maintenance` for non-office sessions |

Middleware is a fast pre-filter only — **every** page and API still performs its own
server-side check (SPEC §4; no trust in middleware alone).

## 5. Office Sidebar Structure (order = information architecture)

Groups open by default on the user's home department; icons lucide; badge counts for
work-queues (new help requests, pending approvals, low stock).

1. **پیشخوان** — `/office` (dashboard widgets per role)
2. **حمایت** — همراهان نور · پرونده‌های حمایتی · درخواست‌های کمک
3. **جذب کمک** — خیرین · کمک‌های مالی · کمپین‌ها · حامیان سازمانی
4. **توانمندسازی و تولید** — برنامه‌ها · تولیدکنندگان · محصولات · تولید
5. **انبار و فروش** — انبار · سفارش‌ها · ارسال و مرجوعی
6. **مالی** — دفتر مالی · هزینه‌ها · مغایرت‌گیری · پرداخت‌ها · گزارش شفافیت
7. **سازمان** — سازمان و کارکنان · ارتباطات · محتوا
8. **نظارت** — گزارش‌ها · سجل حسابرسی
9. **تنظیمات** — کاربران · نقش‌ها · پیکربندی (SADMIN)

## 6. Breadcrumbs & Page Headers

Pattern: `پنل سازمانی / {گروه} / {لیست} / {جزئیات}` — breadcrumb mirrors the sidebar
tree exactly (never mirrors query params). Detail pages show the business code chip
(`پرونده CASE-1405-0042`) next to the opaque-ID URL. Every list page header carries: title,
count badge, primary action (permission-gated), export button (permission-gated), and
saved-filter chips.

## 7. Responsive & Mobile Behavior

- ≥1280px: fixed sidebar (264px) + fluid content; 1024–1279px: collapsible sidebar;
  <1024px: off-canvas drawer (vaul) + top bar with global search and notifications.
- Data tables degrade to stacked cards < 768px, keeping the primary column and a «جزئیات»
  action (identical permission model on all breakpoints).
- RTL: `dir="rtl"` root; all spacing/positioning via logical properties; icons that imply
  direction mirror automatically (lucide + RTL class map).

## 8. State in URLs (shareable views)

List state (page, sort, filters, search `q`) lives in the URL via `nuqs`-style params →
shareable/permalinkable views; form drafts (long case assessments) autosave server-side
per user, not in URLs. Pagination resets on filter change; deep links re-run the exact
scoped query.

---

## Stage 3 additions (implemented 2026-11-09)

**Office (permission-gated pages, sidebar wired into groups «خیرین و حامیان», «کمک‌های
مالی و کمپین‌ها», «مالی», «گزارش‌ها»):**

| Route | Permission | Content |
|---|---|---|
| `/office/donors` · `/office/donors/{id}` | `donor.view` (+`donor.update`, `donor.segment.manage` inside) | donor registry, totals, history, interactions, segments, anonymity switch |
| `/office/donations` · `/office/donations/{id}` | `donation.view` (+create/allocate/refund/receipt perms surface actions) | list + office recording dialog; detail = transactions, allocation ledger, refunds, receipt |
| `/office/allocations` | `donation.allocation.manage` | append-only allocation ledger browser |
| `/office/campaigns` · `/office/campaigns/{id}` | `campaign.view` (+create/update/publish/close) | cards with live progress; detail = workflow actions, cover upload, case links |
| `/office/sponsors` · `/office/sponsors/{id}` | `sponsorship.view` (+manage/installment/document perms) | sponsor profile, representatives (one-time setup token), contracts, installments, documents, donation history |
| `/office/recurring` | `recurring.view` (+`recurring.manage`) | plan table, charge runner, pause/resume/cancel |
| `/office/reports/donations` | `report.view` | 7 report kinds (period/campaign/case/retention/recurring/corporate/restriction) |
| `/office/reconciliations` | `finance.reconciliation.run` | gateway mismatch report + batch closing |

**Public:**

| Route | Access | Content |
|---|---|---|
| `/donate` | public (guests welcome) | donation form (general/campaign, presets, guest identity, anonymous toggle) + active campaign cards + recent supporters |
| `/pay/{authority}` | public | sandbox hosted payment page «بانک آینده‌نگر» (labeled test mode) |
| `/donate/result?authority=…` | public | server-truth polling result page (never trusts frontend claims) |
| `/account/donations` | public session (`donation.own.view`) | donor portal: totals, history, receipts, supported targets, notification preferences |
| `/account/recurring` | public session | recurring plans: create/pause/resume/cancel, amount edit, charge history |
| `/account/sponsorship` | public session scoped by sponsor UserRole | sponsor portal: contracts progress, installments, documents download, representatives, donation history |

---

## Stage 4 routes (implemented) — empowerment, production, commerce, inventory

**Public storefront (app routes; the frozen mirror keeps `/`, `/images/*`, `/custom/*`):**

| Route | Guard | Notes |
|---|---|---|
| `/shop` | public | catalog: search, category chips, sort (newest/bestselling/price), «نمایش ۱۲ محصول بیشتر» pagination, floating cart bar |
| `/shop/[slug]` | public | product page: story + maker attribution, specs, bulk tiers, add-to-cart |
| `/shop/checkout` | public | cart + address + shipping method; server-side pricing; idempotent POST |
| `/shop/orders/[orderNo]` | public | confirmation + guest tracking (orderNo + phone both required) |
| `/pay/[authority]` | public | sandbox hosted payment page (subject-aware: donation or order) |

**Account portal:**

| Route | Guard | Notes |
|---|---|---|
| `/account/orders` | public session | own orders + tracking (order.own.view) |
| `/account/producer` | public session + `UserRole(PRODUCER, scopeType="producer")` + global switch | tasks (start/progress/submit), own products, earnings (pending/approved/payable/paid), ledger |

**Office panel (sidebar groups `empowerment` / `store` / `orders` now live):**

| Route | Permission | Notes |
|---|---|---|
| `/office/programs` · `/office/programs/[id]` | `program.view` | list + detail (participants, enrollment, attendance, assessments, certificates) |
| `/office/producers` · `/office/producers/[id]` | `producer.view` | profiles, portal enable (one-time token), entitlements, payouts |
| `/office/production` · `/office/production/work-orders/[id]` | `production.view` | overview cards, work orders, tasks, QC, materials, finished goods |
| `/office/products` · `/office/products/[id]` | `product.view` | catalog, publish SoD, images, edit |
| `/office/inventory` | `inventory.view` | balances/movements/warehouses tabs + stock operations dialog |
| `/office/orders` · `/office/orders/[id]` | `order.view` | 12-state lifecycle, shipment actions, returns, entitlements |
| `/office/shipments` | `shipment.view` | shipments + returns tabs |
| `/office/store` | `store.dashboard.view` | §10 KPI dashboard (orders, sales, best-sellers, low stock, backlog, earnings, payouts, returns) |
| `/office/revenue` | `revenue_policy.view` | policies (versions), entitlements, payouts |

---

## §11 Stage 6 routes (Organization, HR, Workflow, CMS, Communication, Config, Monitoring)

Office pages live under `/office` behind `requireActorPage` + per-page permission
(deny-by-default; unauthorized → 307 `/office/403`).

| Route | Permission | Module |
|---|---|---|
| `/office/org` | org.view | Organization console (locations/teams/positions/policies/chart) |
| `/office/employees` | employee.view | HR employees list (create gated `employee.manage`) |
| `/office/employees/[id]` | employee.view | Employee detail (P3 salary masked; skills/history/trainings) |
| `/office/tasks` | task.view | Task & workflow console (create/transition/comments/reminders/runners) |
| `/office/calendar` | calendar.view | Calendar (Jalali presentation; events, RSVP, recurrence) |
| `/office/content` | content.view | CMS console (pages workflow, FAQs, banners, testimonials, menus) |
| `/office/communication` | notification.send | Communication center (templates/announcements/outbox/preferences) |
| `/office/settings` | system.settings.manage | Protected settings (secrets write-only) |
| `/office/monitoring` | system.health.view | Monitoring console (security/integrations/jobs/backups) |
| `/office/admin` | admin.dashboard.view | Administration dashboard (configurable widgets) |

**Sidebar IA changes (Stage 6):** new group «گردش کار و تقویم» (وظایف، تقویم سازمانی);
«داشبورد مدیریتی» under پیشخوان; کارکنان under اشخاص now live; سازمان → ساختار سازمانی +
ارتباطات; محتوا → مدیریت محتوا + پرسش‌های متداول; settings → پیکربندی سیستم live;
سجل حسابرسی → پایش سیستم. All stage chips for S6 scopes removed; S7 (درخواست‌های کمک)
stays disabled.

**Public routes (CMS-rendered, RTL Persian, published-only):**

| Route | Rendering | Notes |
|---|---|---|
| `/articles` | server component | published articles/news/success stories + CMS menu header |
| `/articles/[slug]` | server component | detail + SEO metadata (`generateMetadata`); 404 unpublished |
| `/p/[slug]` | server component | generic published pages (about-us …); 404 unpublished |
| `/faq` | server component | active FAQs |
