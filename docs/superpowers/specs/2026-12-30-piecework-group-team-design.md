# Piecework — group / team piecework — design

## Intent
Pay a line/team that produces collectively. A **Team** has effective-dated **members**; the team's
output is logged against the team and its piece pay is **split among members** by the team's rule
(equal, or weighted by each member's worked hours). Each member still receives their own minimum-wage
make-up and OT premium — those are per-member payslip components and are unaffected.

`PieceworkProvider.piece_pay(employee)` becomes **own production (net of rejections) + the member's
share of every team they belong to in the period**. No payroll/engine change.

## Decisions taken (owner, this session)
- **Slice:** group/team piecework, chosen next.
- **Split rule:** configurable per team — **equal** (team pay ÷ members active in the period) or
  **hours-weighted** (by each member's worked hours). Default equal.
- **My engineering calls (flagged for review):** separate `Team` + `TeamMember` (effective-dated) +
  `TeamProduction` log, individual production untouched; a worker may be on a team *and* log individual
  production (additive); **team-output rejections are deferred** to a follow-up (individual rejections
  unchanged); hours for the weighted split come from attendance (`WorkedTimeProvider`) when present,
  else the piecework `WorkedHours` log — same source order as the make-up floor.

## Why now
Garment assembly lines pay by the line/bundle, not the individual — a bundle passes through many
operators and the line's output is shared. Without teams, piece pay can't model line-based factories.

## Goals
- Create a team, set its split rule, and manage effective-dated membership.
- Log a team's production (team × operation × qty × day), idempotent like individual production.
- `piece_pay(member)` includes their share of team output; shares across all members of a team sum to
  the team's piece pay (no money lost to rounding beyond the currency step).
- Each member's make-up/OT still computes on their total piece pay (own + team share) — automatic.

## Non-goals (later)
- Team-output **rejections** (individual rejections unchanged; team rejection netting is a follow-up).
- Skill/grade weighting (owner chose equal + hours-weighted only).
- Nested teams / a member's share feeding another team.
- Per-operation routing/sequencing within a line.

## Anti-goals
- A team member's share depending on data outside the period (membership/production/hours are all
  resolved within `[start, end]`).
- Shares summing to more/less than the team's piece pay beyond a one-currency-step rounding remainder.
- Division by zero (hours-weighted with no logged hours → fall back to equal).
- Cross-module imports; piecework consumes only capabilities.

## Constraints (ERP core principles)
- Module-owned in `piecework`; effective-dated membership (reuse the `effective`/overlap pattern);
  idempotent `source_key` on team production; command/query segregation; house style.
- `PieceworkProvider` signature unchanged (behaviour extended). Piecework gains an **optional consume**
  of `WorkedTimeProvider` (`>=1.2.0`) for the hours-weighted split.

## Approaches considered
**A. Separate Team / TeamMember / TeamProduction (CHOSEN).** Clean separation from individual
production; `piece_pay` sums individual + team shares. Team production is its own idempotent log.
Cons: `piece_pay` must resolve team membership + split.

**B. Reuse `ProductionEntry` with a nullable `team_id` (xor employee_id).** Fewer models but a row
that's sometimes individual, sometimes team — nullable-xor is error-prone and muddies the existing
immutable individual log and its rejection netting. Rejected.

**C. Split team output into per-member `ProductionEntry` rows at log time.** Pre-computes shares, but
freezes them before the period's hours/membership are final (hours-weighted can't be known at log
time) and loses the team as a first-class entity. Rejected.

## What gets built (piecework module)

### Models
- **`Team`**: `id`, `code` (unique), `name`, `allocation_method` (`equal` | `hours_weighted`, default
  `equal`), `is_active`, `created_at`. `db_table = piecework_team`.
- **`TeamMember`**: `id`, `team` (FK, `related_name="members"`), `employee_id` (indexed),
  `effective_from`, `effective_to` (nullable), `created_at`. `db_table = piecework_team_member`.
  A member is "in the team for a period" when `[effective_from, effective_to]` overlaps `[start, end]`.
- **`TeamProduction`**: `id`, `team` (FK), `operation_code`, `quantity`, `work_date` (indexed),
  `source_key` (unique), `created_at`. `db_table = piecework_team_production`.
- Migration `0004`.

### Commands / queries
- Commands: `create_team`, `update_team` (rename/rule/is_active; `code` immutable), `add_team_member`
  (effective-dated), `end_team_member` (set `effective_to`), `log_team_production` (idempotent),
  `delete_team_production`. Audited.
- Queries:
  - `team_piece_pay(team, start, end)` = Σ team production × rate-at-work_date (reuse `_rate_at` + the
    per-code version batch).
  - `members_in_period(team, start, end)` = members whose window overlaps the period. Exact predicate
    (builder-check): `effective_from <= end AND (effective_to IS NULL OR effective_to >= start)`;
    distinct `employee_id`.
  - `member_hours(employee_id, start, end)` = `WorkedTimeProvider.worked_hours + approved_overtime_hours`
    when attendance present and > 0, else piecework `worked_hours + overtime_hours` (module-owned helper).
  - `member_share(employee_id, team, start, end)`:
    - **equal**: `team_piece_pay / len(members_in_period)`; **guard** `len == 0 → 0` (standalone safety;
      from `piece_pay` the employee is always a member, so `len >= 1`).
    - **hours_weighted**: `team_piece_pay × member_hours / Σ member_hours`; if `Σ member_hours == 0`,
      fall back to equal. A member present but with **no logged hours gets a zero share** while present
      members split the pay — intended ("weighted by presence"); shares still sum to team pay.
  - **`piece_pay(employee_id, start, end)`** = individual (produced − rejected, existing, clamped ≥0)
    **+** Σ over teams the employee is in during the period of `member_share(...)`.
    **BLOCKER fix (builder-check):** today `piece_pay` early-returns `0` when the employee has no
    individual `ProductionEntry` rows. A team-only member would then get nothing. Restructure so the
    team-share sum runs **unconditionally** — guard only the Operation-version batch query on the empty
    individual case; the team shares are always added. Team share is additive and not clamped (team pay
    can't be negative without team rejections, which are deferred).

### API (`/piecework`)
- Teams: `GET /teams`, `POST`/`PATCH /teams` (`piecework.operation.manage` — team setup is catalog-like,
  mirroring operations), members `POST /teams/{id}/members` + `DELETE` (end membership).
- Team production: `GET /team-production` (read), `POST`/`DELETE` (manage), idempotent `source_key`.

### FE (under Payroll)
- **Teams** screen: list teams, create/edit (name, split rule), manage members (add with an effective
  date, end a member). SidePanel forms.
- **Team production** screen: log team × operation × qty × date (idempotency key per open), like Production.

### No payroll change
`compute_payslip` reads `PieceworkProvider.piece_pay`; the team share is summed inside piecework, so
make-up/OT and the entitlement exclusion are unchanged — a member's team share flows into their
`piecework` line and feeds their make-up floor automatically.

### Tests (full-stack)
- Equal split: team of 3, output 900 → each member's `piece_pay` includes 300; a member active only
  part of the period still counts (equal) / is weighted down (hours-weighted).
- Hours-weighted split by member hours; Σ member hours 0 → equal fallback; shares sum to team pay
  (± one currency step).
- Member with own production + team membership → `piece_pay` is the sum.
- A member's make-up computes on own + team share (end-to-end `compute_payslip`).
- Team/membership/production CRUD + API idempotency/permissions; effective-dated membership overlap.
- FE Teams + Team-production screens.

## What's left to the builder (my calls)
- Share rounding: compute each member's share with full precision; the payslip's `money()` applies the
  currency step. A sub-step remainder from independent rounding is acceptable (documented); largest-
  remainder allocation is a follow-up if exactness is required.
- `member_hours` uses regular + overtime (total presence on the line) as the weight.
- Teams/members managed under `piecework.operation.manage`; team production under `.production.manage`
  (matching the individual split).
