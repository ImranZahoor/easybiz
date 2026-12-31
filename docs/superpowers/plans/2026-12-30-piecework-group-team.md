# Piecework group/team Implementation Plan

> REQUIRED SUB-SKILL: superpowers:executing-plans (inline). Steps use `- [ ]`.

**Goal:** A team's collective piece pay is split among its effective-dated members (equal or hours-weighted); `PieceworkProvider.piece_pay(member)` = own production (net of rejections) + Σ team shares.

**Spec:** `docs/superpowers/specs/2026-12-30-piecework-group-team-design.md`

## Global Constraints
- Module-owned in `piecework`; no cross-module imports; `PieceworkProvider` signature unchanged (1.1.0).
- Piecework gains optional consume of `WorkedTimeProvider >=1.2.0` (manifest + `capabilities.get`).
- Effective-dated membership; idempotent `source_key`; house style; commits no attribution lines.
- `uv run pytest -p no:cacheprovider`; FE `bunx vitest run --no-file-parallelism`.

## Review Focus
- Team-only member (no individual production) still gets their team share — `piece_pay` must not early-return 0. (Task 1)
- Membership overlap predicate: `effective_from<=end AND (effective_to IS NULL OR effective_to>=start)`. (Task 1)
- Hours-weighted Σhours==0 → equal fallback; equal len==0 → 0; shares sum to team pay. (Task 1)
- Member with own production AND team membership → piece_pay is the sum; make-up computes on the total. (Task 1 e2e)
- Team production idempotency + permission split; effective-dated member add/end. (Task 2)

---

### Task 1: Models, split logic, piece_pay augmentation + tests
**Files:** modify `piecework/{models,commands,queries,manifest.json}`; create `piecework/migrations/0004_team.py`; tests in `tests/test_piecework.py` + `tests/test_payroll_piecework.py`.
**Interfaces:** `Team(code,name,allocation_method,is_active)`, `TeamMember(team,employee_id,effective_from,effective_to)`, `TeamProduction(team,operation_code,quantity,work_date,source_key)`; commands `create_team/update_team/add_team_member/end_team_member/log_team_production/delete_team_production`; queries `team_piece_pay/members_in_period/member_hours/member_share`; `piece_pay` augmented.

- [ ] Step 1: failing tests — equal split (team 3 members, 900 output → each +300, incl. a team-only member with no individual production); hours-weighted (by member_hours; Σ0→equal; zero-hours member →0 share); own+team additive; `test_team_member_makeup_on_total` in test_payroll_piecework (member's make-up computes on own+share). 
- [ ] Step 2: run, verify fail.
- [ ] Step 3: implement models + migration + commands (idempotent team production; code immutable on team update; effective-dated member add/end) + queries (reuse `_rate_at`/version batch for team_piece_pay; overlap predicate; member_hours via `capabilities.get(WorkedTimeProvider, range=">=1.2.0", optional=True)` else piecework WorkedHours; member_share with guards) + `piece_pay` restructured to always add team shares; manifest consume `WorkedTimeProvider`.
- [ ] Step 4: run `tests/test_piecework.py tests/test_payroll_piecework.py` — green.
- [ ] Step 5: commit `feat(piecework): teams — split collective piece pay among members`.

### Task 2: Teams + team-production API
**Files:** modify `piecework/{types,api}`; tests in `tests/test_piecework_api.py`.
**Interfaces:** `GET/POST/PATCH /teams`, `POST /teams/{id}/members` + `DELETE /teams/{id}/members/{member_id}`, `GET/POST/DELETE /team-production`.

- [ ] Step 1: failing tests — team create/list/patch (code immutable), add/end member, team-production 201/idempotent/delete/404, read vs manage perms.
- [ ] Step 2: run, verify fail.
- [ ] Step 3: implement types + routes (teams under `operation.manage`/`production.read`; team production under `production.manage`/`.read`).
- [ ] Step 4: run `tests/test_piecework_api.py` — green.
- [ ] Step 5: commit `feat(piecework): teams + team-production API`.

### Task 3: FE Teams + Team production screens
**Files:** regen client; create `routes/piecework/Teams.tsx` (+ member management) + `TeamProduction.tsx` + tests; modify `pieceworkAdmin.ts`, `app/routes.tsx`, `app/menuToNav.ts` (ROUTE_META ~276/278), `piecework/manifest.json` (menu Teams + Team production).
- [ ] Step 1: restart backend, regen client, confirm hooks + scoped diff.
- [ ] Step 2: failing tests (Teams create + add member; TeamProduction submit with `ui:` source_key).
- [ ] Step 3: implement hooks + screens + routes + ROUTE_META + manifest menu.
- [ ] Step 4: typecheck clean; `bunx vitest run apps/shell/src/routes/piecework` green.
- [ ] Step 5: commit `feat(piecework): Teams + Team production screens`.

## Final
Full `pytest -k "payroll or piecework"` + FE piecework suite green; self-review; whole-branch review subagent (piece_pay semantics changed); fix Critical/Important; sync_modules + migrate acme + demo a team split; open PR (no merge unless asked).
