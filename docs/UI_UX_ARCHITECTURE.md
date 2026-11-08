# UI/UX ARCHITECTURE — Internal Panel & Shared Design System

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Defines the
> enterprise-grade RTL admin experience (SPEC §11) and the shared component system.
> Brand source: `WEBSITE_ANALYSIS.md` §2 — the panel is visually consistent with the
> public site but visually denser and unmistakably professional.

## 1. Design Tokens (extracted from the public site, finalized Stage 1)

| Token | Value | Usage |
|---|---|---|
| `--brand-primary` | `#0f766e` teal | headers, primary buttons, active nav, focus rings |
| `--brand-primary-strong` | `#115e59` | hover/pressed |
| `--brand-accent` | `#92400e` amber-brown | badges, highlights, warnings-that-are-not-errors |
| `--brand-surface` | `#ffffff` on `#f8fafc`-warm canvas | cards / page background |
| `--state-*` | success `#15803d`, warning `#b45309`, danger `#b91c1c`, info `#0369a1` | status semantics |
| Radius | `rounded-2xl` cards · `rounded-xl` inputs · `rounded-full` chips/pills | shape language |
| Shadows | two-step soft shadows (site profile) | elevation only — no hard borders |
| Typography | **Vazirmatn** 400/500/700/800, local woff2 (D-006) — never Google-hosted | |
| Type scale | 12 / 13 / 14 (base) / 16 / 20 / 24 / 30 — 14px base in dense tables, Persian-first line-height 1.7 | |
| Numbers | Persian digits everywhere in UI; money formatted by `lib/money` (e.g. ۵۰۰٬۰۰۰ تومان) | |
| Density | office = comfortable-dense (32px rows); public site stays airy | |

Dark mode: deferred (flagged OPEN_DECISIONS OD-11) — tokens structured to allow it later.

## 2. Admin Layout

```
┌───────────────────────────────────────────────────────────────┐
│ Topbar: ☰ | breadcrumbs | …… global search (⌘K) … | 🔔 | 👤 | │
├───────────┬───────────────────────────────────────────────────┤
│ Sidebar   │ Page header: title · count · primary action · export │
│ (264px,   ├───────────────────────────────────────────────────┤
│ RTL right)│ Content: cards / tables / forms (max-w constraints) │
│ §5 groups │                                                   │
└───────────┴───────────────────────────────────────────────────┘
```

- Sidebar: grouped per `NAVIGATION_AND_ROUTING.md` §5; active section highlighted;
  permission-filtered; badge counts (work queues); collapses to icons ≥1024px, drawer <1024px.
- Topbar: breadcrumbs, global search trigger, notification bell (unread count), user menu
  (profile, session list, logout) — all server-verified actions.
- Page archetypes: **List** (filter bar + table + pagination), **Detail** (summary header +
  tabbed sections + timeline), **Form** (sections, sticky footer actions), **Dashboard**
  (widget grid), **Queue** (triage board for help requests / approvals).

## 3. Dashboard Architecture

- Widget registry (server components) filtered by permission: KPI cards (counts, sums via
  `report.view`), work-queue lists (my pending approvals, new help requests), trend
  sparklines (donations, orders), system health (SADMIN), audit tail (AUDITOR).
- Role home mapping: CEO/SADMIN → org-wide KPIs; SOCIAL_WORKER → my cases + queues;
  FIN_OFFICER → reconciliation + cashflow; STORE_MGR → orders + low stock;
  AUDITOR → audit tail + compliance flags. Empty-permission fallback: profile + links.

## 4. RTL Implementation Rules

- Root `<html lang="fa" dir="rtl">`; all layout via logical properties (`ms-*`, `me-*`,
  `start-*`, `end-*`) — no physical `left/right` in new code.
- Charts: recharts configured `reversed` X-axis + legend right; numbers keep LTR direction
  inside Persian text via `dir="ltr"` micro-wraps where mixed.
- Icon direction mirroring (arrows/chevrons) via a central `<DirIcon>` component.
- Mixed-script safety: order numbers/codes render in Vazirmatn's Latin glyphs with
  `unicode-bidi: isolate` to prevent bidi scrambling.

## 5. Shared Component System (shadcn/ui base + project layer `src/components/nec/*`)

| Component | Purpose / contract |
|---|---|
| `DataTable<T>` | TanStack Table wrapper: server pagination/sort/filter, column config, sticky header, row selection, skeleton loading, empty state, export hook (permission-checked) |
| `FilterBar` | declarative filters (select/date-range/search) synced to URL params |
| `NecForm` | RHF + zod + shadcn Form; Persian digit normalization, submit states, server-error mapping to fields |
| `MoneyInput` | integer Toman, thousand separators, Persian digits, min/max, currency note |
| `JalaliDate` / `JalaliDatePicker` | react-day-picker + Jalali locale; stores UTC |
| `StatusBadge` | unified status→color mapping per entity family |
| `ConfirmDialog` | typed confirmations for destructive/sensitive actions (SPEC §11) |
| `AuditTrail` | timeline of an entity's audit events (audit.view-aware) |
| `PermissionGate` | inline wrapper (children render only if permission) — cosmetic aid only |
| `FileUpload` | drag-drop, type/size validation, private storage path |
| `EmptyState` / `ErrorState` / `LoadingSkeleton` | the four-states contract (§8) |
| `CommandPalette` | ⌘K global search + quick actions (§7) |

All components: RTL-correct, keyboard accessible, Persian labels from a central
dictionary (next-intl), storybook-free but fixture-driven tests.

## 6. Forms & Tables Standards

**Forms:** sectioned, max 2 columns; validation errors inline + summary; dirty-guard on
navigation; autosave drafts for long assessments; submit button shows pending state;
server validation errors map to fields (`API_SPECIFICATION.md` §3); success → toast +
redirect/detail refresh. Destructive actions: typed confirmation (entity code must be typed
for archive of P3 records).

**Tables:** default sort per entity (newest), visible columns per role-family, P3 columns
masked with `●●●•••` + unmask action (logged); pagination controls (RTL-aware); bulk
actions limited to permission-bearing operations; export button renders only with
`*.export` permission and streams CSV with a report row-hash.

## 7. Notifications & Search

- **Toasts** (sonner): transient feedback (saved, sent, error) — bottom-start, Persian.
- **Notification center:** bell dropdown → in-app notifications (unread state server-side),
  "mark all read"; deep-links to the entity.
- **Global search (⌘K):** unified results across permitted domains (cases by code, donors
  by phone, products by sku, orders by orderNo, pages by title) — results strictly filtered
  by the actor's permissions; no result text leaks P3.
- **Per-table search:** server-side, normalized Persian matching (yeh/kaf, ZWNJ).

## 8. The Four States (mandatory on every data surface)

| State | Standard |
|---|---|
| Loading | skeletons matching final layout (no spinners for tables) |
| Empty | illustrated-lite Persian guidance + primary action («پرونده حمایتی ثبت کنید») |
| Error | retry action + error id; server errors never expose internals |
| Success | toast + state change reflected optimistically-safe (server confirm first for money) |

## 9. Accessibility & Quality Bar

- WCAG 2.1 AA targets: contrast ≥ 4.5:1 for text (teal-on-white verified), full keyboard
  nav, focus-visible rings, form labels tied to inputs, `aria-live` for toasts.
- No placeholder-looking UI (SPEC §11): every screen ships with real states, real copy,
  real icons — "coming soon" screens are forbidden in delivered stages.
- Visual regression: key screens snapshotted in tests from Stage 2 onward.
