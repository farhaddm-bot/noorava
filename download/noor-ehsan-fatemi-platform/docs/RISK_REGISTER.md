# RISK REGISTER

> **Status:** Stage 0 (revised per owner's STAGE 0 prompt, 2026-11-09). Reviewed at every
> stage exit; new risks appended with the next ID. Score = Likelihood × Impact (1–5 each).
> Status: `open` → `mitigating` (controls landed) → `accepted` (residual, documented).

| ID | Risk | Category | L | I | Score | Mitigation / Control | Owning stage | Status |
|---|---|---|---|---|---|---|---|---|
| R-01 | `/_next/static` wildcard rewrite shadows the app's own build assets → first real route breaks (404 chunks) | Technical | 5 | 5 | **25** | D-003: replace with frozen explicit mirror-asset list + dual-route probe in every stage's regression step | 1 | open (fix scheduled first task S1) |
| R-02 | Original SSR source lost; site content frozen inside compiled chunks until absorption | Technical | 5 | 3 | 15 | D-002: mirror stays serving `/`; content edits only via `custom/` layers; real data replaces it in S7 | 1–7 | accepted (interim) |
| R-03 | Public-site forms are client-side simulation (mock gateway, localStorage) — operational data loss & donor expectation gap | Business | 4 | 4 | 16 | Help methods hand off via WhatsApp/phone (real workflow today); office instructed not to rely on localStorage; real APIs land S7 | 7 | mitigating |
| R-04 | SQLite write contention under multi-role concurrent office use | Technical | 3 | 4 | 12 | WAL + busy_timeout; short explicit transactions; append-only designs; load sanity check; Postgres only via new ADR (D-004) | 4, 11 | mitigating |
| R-05 | Real PSP credentials unavailable → no real money movement | Business | 4 | 3 | 12 | D-007 adapter interface + mock in explicitly labeled test mode; go-live gate on OD-01 | 6, 11 | open (owner input) |
| R-06 | P3 beneficiary data breach (docs, medical, hardship) | Security | 3 | 5 | 15 | SECURITY §5/§6: private storage, field-level gating, per-read audit, masked auditor view, encrypted at rest; negative tests each stage | 3+ | mitigating |
| R-07 | Scope creep across 20 contexts → stage goals blur, quality drops | Process | 4 | 4 | 16 | SPEC §12 stage protocol (one stage per prompt), ROADMAP exit checklists, docs-as-contract, no implementation without a stage prompt | all | mitigating |
| R-08 | Session/CSRF/portal-isolation misconfiguration | Security | 3 | 5 | 15 | SECURITY §2/§4: portal-scoped cookies, double-submit CSRF, negative tests for every guarded route from S2 | 2+ | mitigating |
| R-09 | Public website regression during Stage 7 absorption (SEO/content parity) | Technical | 3 | 4 | 12 | Parity checklist vs mirror + live-probe in every stage exit; mirror retired only after sign-off | 7 | open |
| R-10 | Context loss between sessions/models (single-developer project) | Process | 4 | 4 | 16 | SPEC §13 doc contract: 18 living docs restore full context; DEVELOPMENT_PROGRESS read-first rule; stage reports with explicit next stage | all | mitigating |
| R-11 | Backup exists but restore fails when needed | Operations | 3 | 5 | 15 | Restore rehearsal before go-live; `VACUUM INTO` consistent copies; migrations+seeds can rebuild schema | 11 | open |
| R-12 | Git history is platform snapshots (UUID messages) — poor traceability | Process | 5 | 2 | 10 | D-008: Conventional Commits from S1; never rewrite platform history | 1+ | mitigating |
| R-13 | Payment callback forgery or replay | Security | 3 | 5 | 15 | Server-side verify only, signature check, idempotency keys, ledger unique transactionIds | 6 | mitigating |
| R-14 | Persian text bugs: digit handling, Yeh/Kaf variants, ZWNJ breaking search & validation | Quality | 4 | 3 | 12 | Central normalization lib (`lib/jalali` + text utils) with fixtures; Persian-shaped unit tests where search/forms ship | 5, 7 | open |
| R-15 | Query performance on large append-only tables (ledger, movements, audit) | Technical | 3 | 3 | 9 | Composite indexes per DATA_MODEL §7; cursor pagination for feeds; audit-log partition-by-period if needed | 10, 11 | open |
| R-16 | Single-process availability (no horizontal failover) | Operations | 2 | 4 | 8 | Platform-managed deployment; backups; documented rollback (snapshot redeploy); acceptable for charity scale — revisit only with new ADR | 11 | accepted |
| R-17 | Public claims (tax deductibility, license) must stay accurate when content becomes DB-driven | Compliance | 2 | 4 | 8 | Content workflow (draft→review→publish) with owner sign-off on legal claims; verify OD-14 | 9 | open |
| R-18 | Pre-platform help requests (in donors' browsers) cannot be migrated server-side | Data | 5 | 2 | 10 | Accept loss (OD-08); tracking codes honored if donors reference them via WhatsApp; no silent promise of migration | 7 | accepted |
| R-19 | Documentation drift (docs stop matching code) | Process | 3 | 4 | 12 | Stage exit checklist requires doc updates in same stage (ROADMAP §0); docs live in repo next to code | all | mitigating |
| R-20 | Role misconfiguration grants excessive access | Security | 3 | 4 | 12 | RBAC registry is data + tests; least-privilege defaults; auditor read-only; role changes audited; quarterly review noted in S11 | 2+ | mitigating |

**Register notes.** R-01 is the only *blocking* technical risk and its fix is the first
task of Stage 1. R-05/R-17/R-18/R-11 require owner input or sign-off — tracked in
`OPEN_DECISIONS.md` (OD-01, OD-14, OD-08, OD-11/13 respectively).
