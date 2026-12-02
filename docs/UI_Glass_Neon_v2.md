# Glass-Neon UI — v2.0.0 (Office Panel + Producer Portal)

> **Status:** Implemented, v2.0.0. Visual layer only — no route, permission, RBAC, or API
> change. Rollback = revert this commit; the previous UI has no data dependency on the
> new classes.

## 1. Design tokens (brand-derived)

Source of truth: the public website identity (UI_UX_ARCHITECTURE §1 — teal `#0f766e`,
amber `#92400e`, warm canvas). Glass-neon edition:

| Token | Value | Use |
|---|---|---|
| `--primary` (scoped) | `#2dd4bf` neon teal | active nav, buttons, KPI glow |
| `--brand-accent` (scoped) | `#fbbf24` neon amber | warnings, awaiting-approval badges |
| canvas | `#0a1216` + teal/amber aurora radial gradients | shell background |
| `--card` (scoped) | `rgba(17,34,39,0.66)` | glass panels with 12px backdrop blur |
| `--state-success/warning/danger/info` | `#34d399 / #fbbf24 / #fb7185 / #38bdf8` | dark-canvas-legible states |

**Activation model:** adding the class `glass-canvas` to a shell wrapper activates a
scoped mirror of the design tokens; every descendant utility (`bg-card`,
`text-muted-foreground`, …) resolves against the glass set automatically. Unscoped
surfaces (public website, login pages) keep the original light identity untouched.

## 2. Files

| File | Change |
|---|---|
| `src/app/globals.css` | appended the Glass-Neon system (scoped tokens + helpers) |
| `src/app/office/(panel)/layout.tsx` | shell wrapper → `glass-canvas` |
| `src/components/nec/office/sidebar.tsx` | glass sidebar, `neon-active` nav, mobile sheet glass, footer v2.0.0 |
| `src/components/nec/office/topbar.tsx` | `glass-topbar` sticky header |
| `src/components/nec/office/stat-card.tsx` | `glass-kpi` + neon numerals |
| `src/components/nec/account/producer-glass-dashboard.tsx` | **new** — Dokan-style producer dashboard |
| `src/app/account/producer/page.tsx` | renders the v2 dashboard (guard unchanged) |
| `package.json` | version 0.2.1 → 2.0.0 |

Helper classes (all in `globals.css`): `glass-canvas`, `glass-side`, `glass-topbar`,
`glass-kpi`, `neon-active`, `neon-text`, `glass-divider`, `glass-badge`, `neon-balance`,
`neon-pulse` (disabled under `prefers-reduced-motion`).

## 3. Producer portal — Dokan reverse-engineering mapping

Reference: Dokan multi-vendor plugin (dokan.co/wordpress) — vendor dashboard, commission
system, withdraw system, vendor management.

| Dokan concept | NEC v2 equivalent |
|---|---|
| Vendor dashboard (standalone, theme-independent) | `ProducerGlassDashboard` — self-contained glass shell inside the public portal |
| Vendor dashboard side menu (Dashboard / Products / Orders / Coupons / Reports / Reviews / Settings) | rail nav: داشبورد، تکالیف تولید، محصولات من، درآمدها، تسویه‌ها، دفتر کل |
| Vendor earnings overview | balance strip (pending/approved/payable/paid/current) as neon-balance cards |
| Withdraw requests | تسویه‌ها section (payout table, `family="payout"` badges — new in v2) |
| Earning reports per vendor | درآمدها section (entitlements per order/product) |
| Vendor order creation / management | out of scope for producer role (RBAC: `order.own.view` read-only) |
| Commission levels (global/vendor/category/product) | backend `revenue_policy` already covers vendor level; multi-level matrix deferred (OPEN-… see DECISIONS) |
| Vendor performance rating | deferred — requires moderation data wiring |

RBAC preserved verbatim: same endpoint (`/api/v1/public/me/producer`), same task action
endpoint, producer-own scope isolation, `StatusBadge` families reused.

## 4. Verification checklist (owner runbook)

1. `bun run dev` → `/office` — dark glass shell, sidebar/topbar/KPI glass, active nav glow.
2. Narrow viewport → mobile sheet renders in glass style.
3. Login as producer with portal enabled → `/account/producer` — rail nav works, all six
   sections render, task actions (start/progress/submit) behave as v1.
4. Public website pages & `/office/login` unchanged (light identity intact).
5. `bun run lint` green; no logic diff (visual classes only).
