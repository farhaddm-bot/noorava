# TECHNICAL ASSESSMENT — Stage 0

> Produced 2026-11-08 per PROJECT_MASTER_SPEC §14: inspect the existing project, assess, and
> prepare the roadmap. **No application code was written in Stage 0.**
> Companion documents: `ROADMAP.md` (what happens next), `DECISIONS.md` (why), `ARCHITECTURE.md`
> (target design).

## 1. Executive Summary

1. **A repository exists and is live.** `/home/z/my-project` is a full-stack Next.js 16
   scaffold (platform template `nextjs_tailwind_shadcn_ts` v0.2.1) whose `src/` is still the
   untouched template, plus one deliberate customization: `next.config.ts` rewrites that serve
   a **static mirror of the charity website** from `public/site` at `/`. The live public
   website **https://noor-ehsan-fatemi.space-z.ai is this app, currently serving website
   v1.2.0** (verified: `app-version 1.2.0`, `app-build 2026-11-08-r2`, all four custom assets
   referenced).
2. **The original SSR application's source is not available.** The first-generation app
   (still running at https://noor-ehsan-fatemi-ksbe.zai-ai.site) was built in a previous,
   lost session; only its SSR output was preserved — by mirroring it into the static package
   that now lives in `public/site`. This is a documented constraint, not a choice
   (DECISIONS D-001/D-002).
3. **Everything interactive on the public website is client-side simulation.** Cart, payment
   gateway (test «بانک آینده‌نگر», always-succeeds card `6219 8610 7457 1290`), the five
   help-method forms (v1.2.0), and their persistence (browser `localStorage`
   `nec-help-requests-v1`) — no backend, no database rows, no real money, no real records.
4. **The database and API surface are empty.** SQLite via Prisma; `db/custom.db` contains only
   template models `User`/`Post`, 0 rows. The only API route is a hello-world. There is no
   authentication, no RBAC, no sessions, no audit — the entire master specification §4–§11 is
   greenfield.
5. **One critical landmine was found** (§8.1): the current wildcard rewrite
   `/_next/static/:path*` shadows this app's own build assets. It works today only because no
   app route is ever visited. The first stage that adds a real page (`/login`, `/office/…`)
   will break unless the rewrite strategy is fixed first. This is Stage 1's first task.
6. **The stack gap is small.** The scaffold already ships nearly every primitive the master
   spec demands (shadcn/ui full set, react-hook-form + zod, TanStack Table/Query, recharts,
   next-intl, vaul, sonner, dnd-kit, framer-motion, Prisma). The work is domain engineering,
   security, and Persian/RTL productization — not stack replacement.

## 2. Inspection Log (Stage 0)

| What | Method | Result |
|---|---|---|
| Live public site (space-z.ai) | raw HTML probe (`scripts/stage0_probe.py`) + content fetch | v1.2.0 live; base sections SSR + JS-injected v1.1.0/v1.2.0 layers |
| Legacy deployment (ksbe.zai-ai.site) | raw HTML probe | alive; base version, no versioning metas; source lost |
| Repository tree | full LS + targeted reads | platform scaffold + `public/site` mirror + tooling |
| `package.json`, configs, `src/*`, `prisma/*`, `Caddyfile` | direct reads | template unmodified except `next.config.ts` |
| Database | sqlite3 inspection | template models only, 0 rows |
| Runtime/services | port + version probes | node v24.22.2, bun 1.3.14, app on :3000, no postgres/redis |
| Git state | `git log/status/remote` | platform snapshot history, branch `main`, no remote, clean (1 untracked probe script) |
| v1.2.0 feature verification | grep of `public/site/custom/help-methods.js` | 5 help methods + runtime nav injection confirmed (`روش‌های کمک` links injected post-hydration) |

## 3. Live Deployment State

```
Internet ──> Caddy edge (:81)                # platform-managed, /home/z/my-project/Caddyfile
              └─ reverse_proxy localhost:3000
                 └─ Next.js 16 standalone    # this repo, output:"standalone"
                     ├─ beforeFiles rewrites:
                     │    /                -> /site/index.html        (public/site mirror v1.2.0)
                     │    /_next/static/*  -> /site/_next/static/*    ⚠ see §8.1
                     │    /images/*        -> /site/images/*
                     │    /custom/*        -> /site/custom/*
                     │    /logo.svg        -> /site/logo.svg
                     └─ (all other routes) -> template pages (currently unused)
```

- **https://noor-ehsan-fatemi.space-z.ai** — named deployment of this repo; serves website
  v1.2.0. This is the canonical public website per the master prompt.
- **https://noor-ehsan-fatemi-ksbe.zai-ai.site** — the original first-session SSR app, still
  running; it is the *origin* that was mirrored into the static package. Its source is not
  recoverable; its rendered output is preserved inside the mirror. No version metas.
- The static mirror is root-path-bound (all asset URLs absolute `/...`); it cannot be served
  under a sub-path. Any future routing change must keep it at `/` until Stage 7 absorbs it.

## 4. Repository State

**Template parts (unmodified, from platform scaffold):**

- `src/app/page.tsx` — Z.ai logo placeholder; `src/app/layout.tsx` — English `lang="en"`,
  Geist (Google) fonts, Z.ai scaffold metadata; `src/app/api/route.ts` — hello world.
- `prisma/schema.prisma` — template `User`/`Post`; `db/custom.db` — empty.
- `src/components/ui/*` — complete shadcn/ui set (48 components), `src/hooks/*`, `src/lib/*`
  (db.ts singleton, utils.ts cn()).
- `examples/websocket/`, `tests/*.sh` — platform template artifacts, not project code.
- `.env` — single key `DATABASE_URL` (SQLite file URL). No secrets present (good).

**Project parts (added by earlier sessions of this project):**

- `public/site/` — the v1.2.0 static website mirror (34 images, 4 local Vazirmatn woff2,
  10 Next chunks/styles mirrored from the original app, `custom/` with 4 files:
  `mobile-opt.{css,js}` v1.1.0 + `help-methods.{css,js}` v1.2.0, `VERSION`=1.2.0,
  `README-راهنمای-انتشار.md`).
- `next.config.ts` — the rewrites described in §3.
- `scripts/` — `mirror_site.sh` (mirror pipeline from the legacy deployment), `patch_v120.py`
  (v1.2.0 upgrades incl. the `window.__NEC_PAY=NB` chunk patch that exposes the site's payment
  store to the help-method forms), `analyze_site.py`, `dump_sections.py`, `inspect_flows.py`,
  `stage0_probe.py` (this stage).
- `download/` — published static packages v1.0.0/v1.1.0/v1.2.0 + zips (user-facing
  deliverables of the previous project phase; not part of the app runtime).

**Git:** branch `main`; history = platform auto-snapshots (`Initial commit` + 5 UUID
messages); no remote; working tree clean apart from the new probe script. Commits are
platform-triggered, not conventional — Stage 1 establishes a real commit discipline on top
(Conventional Commits, English).

## 5. Public Website Inventory (the brand & product reference)

**Base site (SSR, from the original app — preserved in the mirror):**

- Hero («با خرید دست‌سازِ مددجویان، کاسبی با کرامت بساز» — note: predates the همراه نور
  terminology policy; new UI copy will use همراه نور), about/mission strip, support cases
  (پرونده‌های حمایتی), charity shop — 50 products, 12 per page, category filter, cart
  (client-side), donor reviews, financial transparency (charts + client-side report
  download), monthly sponsorship CTA (حامی‌گری ماهانه), FAQ accordion, footer with the
  foundation's canonical contact data.
- Shop products are beneficiary-made handicrafts (pottery, saffron, termeh, turquoise,
  miniature, …) across food / textile / decorative categories — the seed of the future
  `catalog` + `inventory` domains.

**v1.1.0 layer (`custom/mobile-opt.css/js`):** mobile compaction — cases/shop/reviews show 3
items + «نمایش بیشتر» progressive disclosure; ~33% shorter mobile page; desktop untouched.

**v1.2.0 layer (`custom/help-methods.css/js`):** «روش‌های کمک» section between reviews and
monthly sponsorship; 5 cards → 5 validated Persian forms (skill, in-kind, Sadaqah,
Fitriyah/Kaffarah with auto-calculation, money box with 4-step lifecycle); Persian digit
normalization; `09xxxxxxxxx` phone validation; min 10,000 Toman; success view with tracking
code `NEC-YYMMDD-XXXX`; requests stored in `localStorage` (`nec-help-requests-v1`);
WhatsApp/phone handoff to ۰۹۳۸۲۲۱۲۱۹۷; nav links injected into desktop menu, mobile drawer,
and footer at runtime; Sadaqah/fitriyah payments open the site's mock gateway via the
`window.__NEC_PAY` bridge (title/amount injected); mobile bottom-sheet modals, desktop
centered dialogs.

**Brand tokens (to be extracted into the platform design system in Stage 1):**

- Primary teal `#0f766e` (theme-color), accent amber `#92400e`, neutral scale + `border`
  tokens from the compiled Tailwind CSS.
- Typography: Vazirmatn Regular/Medium/Bold/ExtraBold — **local woff2 only** (Iran-accessible,
  zero external requests; the platform template's Geist/Google fonts must not be used for the
  Persian product).
- Shape: `rounded-2xl` cards, soft shadows, generous whitespace; lucide-style stroke icons.
- Direction: RTL; Persian digits in display.

## 6. Technology Stack Assessment

| Layer | Required | Present in repo | Gap |
|---|---|---|---|
| Frontend framework | Next.js | Next 16.1.1, React 19, App Router | none (template unproductized) |
| Language | TypeScript | TS 5 | none |
| Styling / UI | Tailwind + shadcn/ui | Tailwind 4 + full shadcn set | tokens/RTL/Persian not configured |
| Forms / validation | strong FE+BE validation | react-hook-form + zod (unused) | none — wire up |
| Data tables | enterprise grids | TanStack Table + Query (unused) | none — wire up |
| ORM / DB | Prisma | Prisma 6.11 + SQLite (`db/custom.db`) | schema empty; WAL not configured |
| Auth | dual-portal, sessions, RBAC | next-auth 4.24 dep only (unused); no schema | full build (Stage 2) |
| API | documented REST | hello-world route | full build |
| Charts | transparency dashboards | recharts (unused) | wire up with real data (Stage 10) |
| i18n / dates | Persian, Jalali, RTL | next-intl dep; date-fns; no Jalali lib | add Jalali conversion + fa locale |
| Payments | real gateway | mock only (site-side simulation) | adapter interface + mock impl (Stage 6); real credentials pending from owner |
| Testing | automated | none (template `tests/` are platform scripts) | introduce per-stage |
| Logging / errors | centralized, English | none | introduce (Stage 1) |

**Environment:** node v24.22.2, bun 1.3.14, app listening on :3000 in-sandbox; no Postgres,
no Redis (closed ports) — SQLite is the platform database; switching engines would need a
documented justification per SPEC §7 (none exists — D-004).

## 7. Gap Analysis vs Master Specification

| Spec area | Current state | Verdict |
|---|---|---|
| §4 dual portals | nothing — no auth of any kind | build (Stage 2) |
| §5 identity model | no identity tables | design + build (Stage 2) |
| §6 RBAC | nothing | build registry + enforcement + matrix doc (Stage 2) |
| §9 security | no sessions/hashing/rate limits; uploads n/a | build with each stage; hardening Stage 11 |
| §10 data integrity | no financial/inventory data at all | ledger design (Stage 4), movements (Stage 5) |
| §11 UI/UX | public site is polished; internal panel nonexistent | shells (Stage 1), panels per domain |
| §2 domains 1–2 | public read-only text only | Stage 3 |
| §2 domains 3–6 | simulated only | Stage 4 |
| §2 domain 7–8 | implicit in shop copy | Stage 5 |
| §2 domain 9 | client-side cart + mock gateway | Stage 6 |
| public portal accounts | none | Stage 2 (identity) + Stage 7 (self-service) |
| website absorption | static mirror at `/` | Stage 7 |
| §2 domain 12 | nothing | Stage 8 |
| §2 domain 13 | nothing | Stage 9 |
| §2 domain 14 | hardcoded charts on public site | Stage 10 |
| backup / go-live | n/a | Stage 11 |

## 8. Risks & Technical Landmines

### 8.1 Dual-build asset collision (CRITICAL — must fix in Stage 1)

`next.config.ts` rewrites `/_next/static/:path*` to `/site/_next/static/:path*` in
`beforeFiles`. This wildcard **shadows the app's own build assets**: the mirror's chunk
hashes (e.g. `84e4c095…`) belong to the *original* app's build, while this app's own pages
(`/login`, `/office/…`) load chunks with *this* build's hashes — which the rewrite would
try to resolve inside `public/site`, where they do not exist → 404 → broken pages.
It works today only because no app route is ever requested. **Fix (Stage 1, D-003):**
replace the wildcard with an explicit, frozen list of rewrites for the mirror's known assets
(9 chunks + 1 css + 4 Vazirmatn woff2 + `turbopack` chunk), letting all other `/_next/static`
requests fall through to the app's real assets. The mirror is versioned and frozen
(`VERSION 1.2.0`), so the list is stable; it must be regenerated if the mirror is ever
upgraded.

### 8.2 Lost original source

The first-generation SSR app's source is gone; only its rendered output (the mirror) and a
runtime chunk patch (`__NEC_PAY`) survive. Consequences: the base site's data (products,
cases, reviews, chart figures) is **frozen inside compiled chunks** — not editable, not
queryable. Stage 7 replaces this content with real, database-driven pages; until then the
public site cannot gain new content (only the `custom/` JS layers can evolve it).

### 8.3 Client-side-only money & records

The mock gateway, cart, and form submissions look real to users but persist nothing
server-side. Until Stages 4–7 land, **no operational value** should be attributed to them;
the office must not rely on `localStorage` requests. (Interim: the v1.2.0 forms hand off via
WhatsApp/phone — that's the current real workflow.)

### 8.4 SQLite under a multi-role web app

SQLite serializes writers. With WAL + `busy_timeout` and a charity-scale workload this is
sound; the immutable-ledger design (Stage 4) must batch approvals and use explicit
transactions. If a documented need for higher write concurrency emerges, migration to
PostgreSQL is a schema-provider switch — but per SPEC §7 that requires justification
(D-004), not preference.

### 8.5 Platform git history

Commits are platform snapshots with UUID messages. Do not rewrite history; layer a normal
conventional-commit discipline from Stage 1 onward (D-008 note in DECISIONS).

### 8.6 Root-path binding

The mirror (and any absorbed pages during Stages 1–6) must remain at domain root; the
`/office` and portal routes must never be exposed under a sub-path deployment. The
deployment target is the platform named deployment (currently no custom domain) — go-live
domain decision deferred to Stage 11 (ROADMAP open items).

### 8.7 Geist fonts in the template layout

`src/app/layout.tsx` pulls Geist via `next/font/google` — a build-time network dependency
and wrong typography for a Persian product. Stage 1 replaces the root layout with a Persian
RTL layout using local Vazirmatn (already in repo) — safe, because the live site at `/` is a
static file that bypasses the app layout entirely.

## 9. Constraints & Invariants (must hold during all stages)

1. The live public website stays up and healthy at https://noor-ehsan-fatemi.space-z.ai
   throughout development (deployment = snapshot of this repo; every stage ends deployable).
2. No stack replacement without a recorded justification (SPEC §7 / DECISIONS).
3. Persian-first UI with RTL; English engineering layer; terminology per DOMAIN_GLOSSARY.
4. Money: integer Toman; dates: UTC Gregorian internal / Jalali display; Persian digits
   display-only.
5. Sensitive data (beneficiary identity, family, medical, financial) never in public APIs,
   URLs, logs, or analytics (SPEC §9).
6. Every new route and API enforces its own authorization; menu visibility is never security.
7. The `download/` static packages remain the published website artifacts until Stage 7
   absorbs the site; keep them in sync if the mirror changes.

## 10. Conclusion

The project starts from a *working, deployed public website* (v1.2.0) on top of a *clean,
well-provisioned full-stack scaffold*, with the *original source lost* and *all server-side
functionality greenfield*. The plan: fix the asset-routing landmine, productize the scaffold
for Persian/RTL, then build the platform domain-by-domain behind dual portals — absorbing
the static website last, once real data can replace the frozen mirror. Proceed to
`ROADMAP.md`.

## 11. Addendum — 2026-11-09 re-verification (Stage 0 revised)

Re-probed and re-verified per the owner's formal STAGE 0 prompt: live site still v1.2.0
(build `2026-11-08-r2`, ETag/size match), legacy deployment still 200 OK, `next.config.ts`
rewrites unchanged (§8.1 landmine confirmed intact), Prisma schema still template-only
(`User`/`Post`, 0 rows), scaffold deps unchanged. Product-level analysis added in
`WEBSITE_ANALYSIS.md`; design baseline expanded into `BOUNDED_CONTEXTS.md`, `DATA_MODEL.md`,
`RBAC_MATRIX.md`, `API_SPECIFICATION.md`, `NAVIGATION_AND_ROUTING.md`,
`UI_UX_ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `RISK_REGISTER.md`,
`OPEN_DECISIONS.md` (rationale: DECISIONS D-010). No application code written.
