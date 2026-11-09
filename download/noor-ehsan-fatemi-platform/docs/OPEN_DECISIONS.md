# OPEN DECISIONS — Unresolved Items Requiring Owner Input

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Per SPEC §14 only
> genuinely blocking questions are asked; everything below is **non-blocking** for the
> next stage (Stage 1) and is flagged early with the stage that needs it. When the owner
> decides, the outcome moves to `DECISIONS.md` as an ADR and the row here is closed.

| ID | Decision | Options | Recommendation (engineering default until decided) | Needed by | Blocking? |
|---|---|---|---|---|---|
| OD-01 | Real payment PSP + merchant credentials | Zarinpal / IDPay / Sepan / bank merchant (زرین‌پال، آیدی‌پی، سپ) | Keep mock adapter in explicitly labeled test mode; integrate whichever PSP the foundation holds a merchant account with | Stage 6 | Blocks real money only, not build |
| OD-02 | Go-live domain | keep `noor-ehsan-fatemi.space-z.ai` vs custom foundation domain + DNS | Platform deployment until Stage 11; custom domain preferred for trust if available | Stage 11 | No |
| OD-03 | Public-portal login method | email+password v1 vs phone-OTP (needs SMS provider: کاوه‌نگار / ملی‌پیامک) | email+password v1; add OTP later as an additional factor | Stage 2 (v1), later (OTP) | No |
| OD-04 | Sensitive-data policy sign-off (P3 access, retention) | who may unmask: social worker+dept manager+CEO; auditor masked; retention months for documents | Engineering enforces RBAC_MATRIX defaults; owner confirms retention & unmask rules | Stage 3 | Sign-off only |
| OD-05 | Higher-resolution brand assets (logo, hero) | current `logo.svg` vs provided brand pack | proceed with current assets; swap when provided | Stage 1 (cosmetic) | No |
| OD-06 | Default display currency | Toman (site standard) vs Rial | Toman; Rial remains a config option (`lib/money`) | Stage 1 config | No |
| OD-07 | Donor receipts numbering format | `R-<JalaliYear>-<seq>` vs plain serial | `R-1405-000123` style (Jalali year + sequence) | Stage 4 | No |
| OD-08 | Legacy help-request migration | accept loss of browser-local records vs manual re-entry via tracking codes via WhatsApp | accept loss; honor tracking codes manually if donors reference them | Stage 7 | No (accepted risk R-18) |
| OD-09 | Payroll/salary scope inside HR | out of scope v1 vs basic salary records | out of scope v1 — Employee master data only | Stage 8 | No |
| OD-10 | Languages beyond Persian | fa-only v1 vs fa+en | fa-only v1; next-intl ready for later | post-v1 | No |
| OD-11 | Dark mode for office panel | deferred vs v1 | deferred; tokens structured for it (UI/UX §1) | post-v1 | No |
| OD-12 | Upload anti-virus engine | engine-less v1 (validation-only) vs ClamAV/service | validation-only v1 with AV hook stubbed in the upload pipeline | Stage 3 | No |
| OD-13 | Off-site backup storage | sandbox-only vs platform object storage / external | sandbox nightly snapshots now; off-site copy when storage available | Stage 11 | No |
| OD-14 | Legal claims verification (tax deductibility, MOI license text) | owner confirms exact wording before it becomes DB content | keep current public wording verbatim at absorption; owner review in content workflow | Stage 9 | Sign-off only |
| OD-15 | Two-person control on SUPER_ADMIN role changes | enforce second SUPER_ADMIN vs single-admin + auditor review | single-admin + mandatory auditor review queue while team is small | Stage 2 | No |

**Asked-and-answered log:** none yet — the owner has answered zero blocking questions so
far because none were blocking (SPEC §14 rule respected).
