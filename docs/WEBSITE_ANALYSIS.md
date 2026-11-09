# WEBSITE ANALYSIS — Public Website (brand & product reference)

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Companion to
> `TECHNICAL_ASSESSMENT.md` (technical as-is) — this document analyzes the *product*:
> branding, IA, modules, workflows, forms, data concepts, and integration points.
> Source of evidence: live site https://noor-ehsan-fatemi.space-z.ai (v1.2.0, build
> `2026-11-08-r2`), probed 2026-11-09 (extraction script: `scripts/stage0_website_extract.py`).

---

## 1. Site Identity

| Attribute | Value |
|---|---|
| Title | «موسسه خیریه نور احسان فاطمی \| فروشگاه محصولات دست‌ساز مددجویان» |
| Meta description | خرید محصولات دست‌ساز مددجویان با مجوز رسمی وزارت کشور، شفافیت مالی کامل و رسید رسمی برای هر کمک. «کمک شما امانت ماست.» |
| License claim | مجوز رسمی وزارت کشور (official Ministry of Interior license) |
| Slogan | «کمک شما امانت ماست» — "Your donation is a trust with us" |
| Version metas | `app-version 1.2.0`, `app-build 2026-11-08-r2` |
| Language / direction | Persian, RTL |

**Terminology note:** the SSR title/meta and hero still use «مددجو/مددجویان» — the site
predates the binding terminology policy. All new platform copy uses «همراه نور»
(`DOMAIN_GLOSSARY.md` §1); Stage 7 absorption must rewrite these strings.

## 2. Branding

- **Palette:** primary teal `#0f766e` (`theme-color` meta, headers, CTAs, icons); accent
  amber/brown `#92400e` (highlights, badges); warm neutral background + card whites; soft
  borders. (Compiled Tailwind CSS in the mirror; tokens to be extracted in Stage 1.)
- **Typography:** Vazirmatn Regular / Medium / Bold / ExtraBold — **local woff2 only**
  (`/_next/static/media/…`), zero external font requests. Persian digits (۰-۹) in display.
- **Shape & density:** `rounded-2xl` cards, soft shadows, generous whitespace, hero image
  (`hero.png`), real product photography (34 images).
- **Tone of voice:** dignified, trust-building, transparency-first; never pity-driven.
  Headlines pair donor action with beneficiary dignity (e.g. «با خرید دست‌سازِ
  مددجویان، کاسبی با کرامت بساز» — "Build trade with dignity").
- **Icons:** lucide-style stroke icons (from the original app build).

## 3. Information Architecture & Navigation

**Desktop menu (anchors, in order):**

| # | Label | Target |
|---|---|---|
| 1 | خانه | `#home` |
| 2 | پرونده‌های حمایتی | `#cases` |
| 3 | فروشگاه دست‌ساز | `#shop` |
| 4 | روش‌های کمک *(injected at runtime by v1.2.0)* | `#help-methods` |
| 5 | شفافیت مالی | `#transparency` |
| 6 | نظرات خیرین | `#testimonials` |
| 7 | سوالات متداول | `#faq` |

Mobile: hamburger drawer with the same items + sticky call CTA; v1.1.0 compaction shows
3 items per list section with «نمایش بیشتر» progressive disclosure.

**Footer (canonical foundation data — single source of truth):** name, license claim,
phone/WhatsApp ۰۹۳۸۲۲۱۲۱۹۷, email `info@noorehsanfatemi.org`, address (تهران، خیابان
کریم‌خان زند، خیابان خردمند شمالی، پلاک ۲۴، طبقه سوم), working hours (شنبه تا پنجشنبه
۸ تا ۱۷), plus transparency documents and social proof links.

**Primary CTAs:** «حامی شو» (become a sponsor), «مشاهده فروشگاه», «حمایت از این پرونده»
(support this case), «حامی ماهانهٔ … شو» (monthly tiers), «دانلود گزارش شفافیت ۱۴۰۴».

## 4. Modules & Sections (single-page app)

| # | Section | Business function | Future platform context |
|---|---|---|---|
| 1 | Hero (`#home`) | Mission pitch + dual CTA (shop / sponsor) | Content Management |
| 2 | Trust strip | License, transparency promise, official receipt promise | Content |
| 3 | پرونده‌های حمایتی (`#cases`) | Real support cases with photos, story, need amount, progress, «حمایت از این پرونده» | Cases + Campaigns |
| 4 | فروشگاه دست‌ساز (`#shop`) | 50 beneficiary-made products; categories همه ۵۰ / صنایع دستی ۱۴ / خوراکی ۱۵ / کیف و بافت ۶ / زیورآلات ۳ / بسته‌بندی و هدیه ۸ / مراقبت و خانه ۴; 12-per-page load-more; «افزودن» → cart | Catalog + E-commerce |
| 5 | روش‌های کمک (v1.2.0) | 5 structured help types with validated forms | Donations (help requests) |
| 6 | شفافیت مالی (`#transparency`) | «هر تومان، جایی مشخص خرج می‌شود» — allocation charts, downloadable annual report ۱۴۰۴ (تأییدشده), board minutes, beneficiary privacy charter, e-trust symbol, MOI license | Finance + Reporting |
| 7 | نظرات خیرین (`#testimonials`) | Donor reviews | Communication / Content |
| 8 | توانمندسازی strip | «از یک کمک تا یک کسب‌وکار مستقل» — from aid to independent business | Empowerment |
| 9 | حامی‌گری ماهانه | 3 tiers: همدل / همراه / هم‌بنیان‌گذار | Donations (recurring) |
| 10 | FAQ (`#faq`) | 6 questions: money reaching beneficiaries, tax deductibility, producer share of sales, beneficiary privacy, cancelling monthly sponsorship, product returns | Content |

## 5. User-Facing Workflows (as implemented today)

1. **Browse → cart → checkout (SIMULATED):** add product → client-side cart → mock gateway
   «بانک آینده‌نگر» (always-succeed test card `6219 8610 7457 1290`) → success screen.
   Nothing persists server-side. → replaced by Orders + Payments (Stage 6) + storefront (Stage 7).
2. **Support a case:** CTA opens the same mock payment with case context. → Case-directed
   donation allocation (Stage 4).
3. **Monthly sponsorship:** 3 tier cards → mock recurring payment intent. → `RecurringDonation`
   pledges (Stage 4) with real gateway + donor portal management (Stage 7).
4. **Help methods (v1.2.0, REAL handoff):** 5 forms (skill, in-kind, sadaqah, fitriyah/kaffarah,
   money box) → validation → localStorage record + tracking code `NEC-YYMMDD-XXXX` →
   WhatsApp/phone handoff to ۰۹۳۸۲۲۱۲۱۹۷. Sadaqah/fitriyah payments open the mock gateway
   via the `window.__NEC_PAY` bridge. → `HelpRequest` entities + office work queue (Stage 7).
5. **Transparency downloads:** static PDF/chart figures (frozen in compiled chunks).
   → live ledger-driven reports (Stage 10).
6. **Contact:** `tel:` / `mailto:` links only; no contact form yet. → `ContactMessage` inbox (Stage 9).

## 6. Forms Inventory (public site today)

| Form | Fields & validation | Persistence |
|---|---|---|
| Skill contribution (کمک تخصصی) | full name, phone `09xxxxxxxxx` (normalized Persian digits), skill, availability/period, description | localStorage `nec-help-requests-v1` |
| In-kind (اهدای کالا) | name, phone, item list, condition, delivery method (pickup/post/in-person) | same |
| Sadaqah (صدقه) | amount ≥ 10,000 Toman, intent (نیّت), one-off or recurring daily/weekly/monthly | same + mock gateway via `__NEC_PAY` |
| Fitriyah & Kaffarah (فطریه و کفاره) | head-count / missed-fast days → auto-calculated amount (editable), «طبق نظر مرجع تقلید» advisory | same |
| Money box (قلک صدقه) | address/contact; 4-step lifecycle request → saving → announce → collection | same |

All forms: Persian digit normalization, inline errors, success view with tracking code,
mobile bottom-sheet / desktop centered modal (v1.2.0 UX patterns to re-implement natively
in Stage 7).

## 7. Data Concepts Already Exposed to the Public

- **Products:** 50 items, 6 categories, Persian names/photos, price display, category filter
  counts — the future `Product` + `ProductCategory` seed data (frozen inside compiled chunks;
  must be re-keyed into the DB in Stage 5/7).
- **Support cases:** story, photo, need amount, progress % — future `SupportCase` + public
  case pages (real data from Stage 3/7).
- **Donor reviews:** testimonials — future `Content` entries with moderation.
- **Transparency figures:** allocation chart percentages + annual report ۱۴۰۴ — must be
  reconciled with the real `Ledger` when Stage 10 goes live (numbers may differ from the
  frozen placeholders; the real figures win).
- **Foundation canonical data:** footer block (see §3) — becomes `SystemConfiguration`
  seed values.

## 8. Integration Points (current → target)

| Point | Today | Target platform integration |
|---|---|---|
| Payment bridge | `window.__NEC_PAY` client shim into the mock gateway store | Server-side `PaymentGateway` adapter interface (D-007); bridge retired in Stage 7 |
| Help-request records | `localStorage` only | `HelpRequest` API + DB (Stage 7); office work queue |
| WhatsApp/phone handoff | `tel:` / `wa.me` to ۰۹۳۸۲۲۱۲۱۹۷ | Remains as operational fallback; notifications/superseded by portal |
| Contact | `mailto:` | `ContactMessage` inbox (Stage 9) |
| Assets | absolute root paths `/...` | Root-path binding constraint until absorption (D-002/D-003) |
| External requests | **none** (fonts local, no CDN) | Platform must preserve Iran-accessibility: no foreign CDN/fonts (D-006) |

## 9. Implications for the Internal Panel (integration requirements)

1. The office panel must **extend, not clash**: same brand tokens (teal/amber/Vazirmatn/RTL)
   but a denser, enterprise visual register (see `UI_UX_ARCHITECTURE.md`).
2. Every public concept (case, product, review, help request, transparency figure) must have
   an owning admin surface — the mapping in §4's last column is the contract.
3. Content the public already sees (license, privacy charter, FAQ answers, tiers) becomes
   **seed content** in the platform, not new copy to invent.
4. Terminology migration («مددجو» → «همراه نور») is mandatory at Stage 7 absorption,
   including `<title>`/meta (currently the only public violations).
5. Zero-external-request principle is an invariant for the whole platform.
