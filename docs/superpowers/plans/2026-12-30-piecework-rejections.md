# Piecework rejections (pay on accepted output) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline). Steps use `- [ ]`.

**Goal:** Pay piece-rate workers on net-accepted output: a piecework Rejection log nets rejected pieces out of `piece_pay`, with hours (and so the make-up floor) untouched.

**Architecture:** New `piecework.Rejection` idempotent log; `queries.piece_pay` subtracts `Σ rejected×rate-at-work_date` (clamped ≥0); API + FE mirror production. No payroll/engine change.

**Spec:** `docs/superpowers/specs/2026-12-30-piecework-rejections-design.md`

## Global Constraints
- No cross-module imports; netting inside `piecework.queries.piece_pay`; `PieceworkProvider` signature unchanged.
- Idempotent `source_key`; effective-dated rate reuse (`_rate_at`); clamp `piece_pay` at `max(0, …)`.
- House style; commits no attribution lines; `uv run pytest -p no:cacheprovider`; FE `bunx vitest run --no-file-parallelism`.

## Review Focus
- Reject valued at the rate effective on its own `work_date`, not the latest rate. (Task 1)
- Rejects exceeding production clamp `piece_pay` at 0, never negative. (Task 1)
- Reject lowers the `piecework` line but the make-up floor tops gross back up (hours intact). (Task 1 e2e)
- Idempotent `source_key` + permission split on the API; delete→404. (Task 2)
- `delete_rejection` restores pay (rework passed). (Task 1/2)

---

### Task 1: Rejection model, netting, migration + tests
**Files:** modify `piecework/{models,commands,queries}.py`; create `piecework/migrations/0003_rejection.py`; tests in `tests/test_piecework.py` + `tests/test_payroll_piecework.py`.
**Interfaces:** `Rejection(employee_id, operation_code, quantity, work_date, reason, source_key)`; `commands.log_rejection(...)`/`delete_rejection(id,*,actor_id)`; `queries.list_rejections(...)`; `queries.piece_pay` nets rejects.

- [ ] Step 1: failing tests — `test_piece_pay_nets_rejections` (produce 100@5 then reject 30 → 350; reject across a rate change valued at work_date rate; rejects>produced → clamp 0), `test_delete_rejection_restores_pay`, and in `test_payroll_piecework` `test_reject_lowers_piece_but_makeup_tops_up` (reject drops piece below floor → gross stays at `min_wage_hourly×hours`).
- [ ] Step 2: run, verify fail.
- [ ] Step 3: implement model + migration + commands (idempotent, IntegrityError→existing; delete 404) + `list_rejections` + `piece_pay` netting (reuse the per-code version batch + `_rate_at`, subtract Σ rejected×rate, `max(0,…)`).
- [ ] Step 4: run `tests/test_piecework.py tests/test_payroll_piecework.py` — green.
- [ ] Step 5: commit `feat(piecework): rejection log — pay on net-accepted output`.

### Task 2: Rejections API
**Files:** modify `piecework/{types,api}.py`; tests in `tests/test_piecework_api.py`.
**Interfaces:** `RejectionIn{employee_id,operation_code,quantity,work_date,reason?,source_key?}`, `RejectionOut`; `GET /piecework/rejections` (read), `POST`/`DELETE` (manage).

- [ ] Step 1: failing tests — `test_rejection_api` (201 + list + idempotent replay), `test_rejection_delete_and_404`, `test_rejection_read_perm_required`.
- [ ] Step 2: run, verify fail.
- [ ] Step 3: implement types (2dp-normalized out) + 3 routes mirroring production.
- [ ] Step 4: run `tests/test_piecework_api.py` — green.
- [ ] Step 5: commit `feat(piecework): rejections API (idempotent, permissioned)`.

### Task 3: FE Rejections screen
**Files:** regenerate client; create `routes/piecework/Rejections.tsx` + `Rejections.test.tsx`; modify `pieceworkAdmin.ts`, `app/routes.tsx`, `app/menuToNav.ts` (ROUTE_META order ~274), `piecework/manifest.json` (menu Rejections, perm `piecework.production.read`).
**Interfaces:** `useRejections`/`useLogRejection`/`useDeleteRejection`.

- [ ] Step 1: restart backend, `refresh-schema` + `generate`, confirm Rejection hooks + scoped diff.
- [ ] Step 2: failing `Rejections.test.tsx` (fills form, submits, payload carries qty + `ui:` source_key).
- [ ] Step 3: implement hooks + `Rejections.tsx` (worker/operation/date/qty/reason, source_key per open) + route + ROUTE_META + manifest menu.
- [ ] Step 4: `typecheck` clean; `bunx vitest run apps/shell/src/routes/piecework` green.
- [ ] Step 5: commit `feat(piecework): Rejections screen`.

## Final
Full `uv run pytest -k "payroll or piecework"` + FE piecework suite green; self-review the diff; sync_modules + migrate acme; log a demo rejection on acme PW1 to show make-up absorbing it; open PR (no merge unless asked).
