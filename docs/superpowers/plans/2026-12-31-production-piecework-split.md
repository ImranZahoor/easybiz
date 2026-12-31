# Production / piecework split — implementation plan (clean rebuild)

> REQUIRED SUB-SKILL: superpowers:executing-plans (inline). Steps use `- [ ]`.

**Goal:** Carve production *facts* into a new `production` module (provides `ProductionProvider`); reduce `piecework` to *pay* (rates + split rule + `piece_pay`), consuming production + HR. Payroll untouched. No data preservation (dev rebuild).

**Spec:** `docs/superpowers/specs/2026-12-31-production-piecework-split-design.md`

## Global Constraints
- New contract `ProductionProvider` in `core/contracts.py`; `PieceworkProvider` signature unchanged (1.2.0).
- `piecework` `requires` production; consumes ProductionProvider + EmployeeProvider + optional WorkedTimeProvider.
- No cross-module imports; capability contracts only. One line per worker = `EmployeeInfo.org_unit_id`.
- House style; commits no attribution lines; `uv run pytest -p no:cacheprovider`; FE `bunx vitest`.

## Review Focus
- `piece_pay` values each produced line at the rate effective on its work_date (own + single-line team share); team-only / no-org_unit workers correct. (Task 2)
- Rate catalog effective-dated, code immutable; `_rate_at` reused. (Task 2)
- Equal split = team pay ÷ `list_active(period_end, org_unit)`; hours-weighted + Σ0 fallback. (Task 2)
- ProductionProvider returns net-of-rejection lines so piecework never re-does QC. (Task 1)
- Permissions re-seeded fresh (`production.*` + `piecework.rate.manage`); acme roles re-granted. (Task 5)

---

### Task 1: New `production` module (facts + ProductionProvider)
**Files:** `core/contracts.py` (+ProductionProvider, +ProducedLine); `config/settings.py` + `.env.example` (add module); `easybiz/modules/production/{__init__,apps,manifest.json,models,commands,queries,providers,errors,types,api}.py` + `migrations/{__init__,0001_initial}.py`; tests `tests/test_production.py`.
- Models: Operation(code unique,name,unit,pieces_per_unit,is_active); ProductionEntry; TeamProduction(org_unit_id); Rejection; WorkedHours(hours/overtime/idle) — copy from current piecework (db_table `production_*`).
- commands/queries: mirror current piecework (log/delete each; list; `accepted_production`/`team_production` returning `ProducedLine(operation_code,work_date,quantity)` net of rejections; worked/overtime/idle sums).
- providers: register ProductionProvider 1.0.0. manifest: provides ProductionProvider; permissions production.operation.manage/.read/.manage; role production_admin; extension point production.ingest_adaptors; menu (Operations/Production/Worked hours/Rejections/Team production).
- [ ] TDD: accepted_production nets rejections; team_production by org_unit; hours sums; idempotent logs. Then implement. Commit `feat(production): new module — shop-floor facts + ProductionProvider`.

### Task 2: Reduce `piecework` to pay (Rate + LineSplit + piece_pay via contracts)
**Files:** `easybiz/modules/piecework/{models,commands,queries,providers,manifest.json,types,api}.py`; migrations (DeleteModel old + 000N create Rate/LineSplit); tests `tests/test_piecework.py` (rewrite), `tests/test_payroll_piecework.py` (keep, adjust setup to use production).
- Models: Rate(operation_code,rate,effective_from, unique(code,effective_from)); LineSplit(org_unit_id unique, allocation_method). Delete Operation/ProductionEntry/TeamProduction/Rejection/WorkedHours/Team/TeamMember.
- queries: `_rate_at` kept; `piece_pay` = Σ ProductionProvider.accepted_production × rate-at-date + member share of team_production for the worker's org_unit (members via EmployeeProvider.list_active(period_end,org_unit); hours via ProductionProvider/attendance). worked/ot/idle passthrough from ProductionProvider.
- providers: PieceworkProvider unchanged (1.2.0) delegating to the new queries. manifest: requires production; consumes ProductionProvider(>=1.0.0)+EmployeeProvider+WorkedTimeProvider(opt); permissions piecework.rate.manage/.read; role piecework_admin.
- commands: create/update rate (code immutable), set line split.
- [ ] TDD: piece_pay own+team via production; one-line share; equal/hours-weighted/fallback; clamp; no-org_unit = own only. Adjust test_payroll_piecework helpers to log facts through production commands. Commit `refactor(piecework): pay-only — rates + split, consumes ProductionProvider`.

### Task 3: APIs
**Files:** production `types.py`/`api.py` (operations/production/worked-hours/rejections/team-production, team-production by org_unit_id); piecework `types.py`/`api.py` (rates CRUD + line-splits); tests `tests/test_production_api.py`, `tests/test_piecework_api.py` (rewrite to rates).
- [ ] TDD per module (idempotency/permissions/404). Commit `feat(production): facts API; refactor(piecework): rates API`.

### Task 4: Frontend re-home + client regen
**Files:** regen client; new `routes/production/*` (Operations, Production, WorkedHours, Rejections, TeamProduction with org-unit picker) + tests; `routes/piecework/*` reduced to Rates + LineSplits; `app/routes.tsx`, `app/menuToNav.ts` (production nav group + piecework pay group), both manifests' menus; delete moved piecework screens.
- [ ] typecheck + vitest. Commit `feat(frontend): production screens + piecework rates/line-splits`.

### Task 5: Enable on acme + regression + review
- [ ] sync_modules; enable production on acme; migrate_schemas; re-seed acme demo (operations via production, a rate via piecework, team production by org_unit). Full `pytest -k "payroll or piecework or production"`; whole-branch review; fix Critical/Important; open PR (no merge unless asked).

## Notes
- payroll make-up/OT/idle unchanged (still read PieceworkProvider). EXCLUDED_FROM_ENTITLEMENT unchanged.
- Normalized-pieces (`total_pieces`) stays production-side (pieces_per_unit on production.Operation).
