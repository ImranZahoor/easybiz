# Annual leave renewal — Design

**Status:** approved (2026-12-16) · **Module:** `easybiz/modules/hr`
**Origin:** the probation-leave review (#139) flagged that entitlement is granted once (hire/completion) and never refreshed. This adds the yearly renewal with carryover.

## Intent

Each calendar year, refresh every active employee's **paid annual** leave entitlement, carrying unused days from the prior year up to the per-type cap. This is the missing "annual" half of the leave model; probation handled the first (hire) year.

## Decisions (owner)

- **Carryover:** cap-limited. `carryover = max(0, min(prior_year_remaining, carryover_cap or 0))`; `new_balance = min(carryover + accrual_rate, max_balance or ∞)`. `carryover_cap` unset/0 ⇒ use-it-or-lose-it. All per leave type (fields already exist).
- **Trigger:** a `renew_annual_leave` management command, run yearly (e.g. Jan 1) via the deploy's scheduler — same deferred-cron pattern as `grant_probation_entitlements`.

## Design

`renew_annual_leave(as_of: date) -> int` — for `year = as_of.year`, prior `year-1`:
- For each active employee whose `hire_date.year < year` (the hire year is already covered by the hire/completion grant), and each active **paid** `annual` leave type:
  - Idempotent: skip if a `renewal:{year}` grant already exists on the `(employee, type, year)` balance.
  - `prior_remaining` = the `(employee, type, year-1)` balance (0 if none).
  - `carryover = max(0, min(prior_remaining, carryover_cap or 0))`.
  - `new_balance = min(carryover + accrual_rate, max_balance)` (no cap if `max_balance` is null).
  - Set the year balance to `new_balance` and record an `AccrualGrant(period_key="renewal:{year}", amount=delta)`.
- Returns the number of (employee, type) balances renewed.

A `renew_annual_leave` management command calls it with `date.today()` across hr-enabled tenants (mirrors `grant_probation_entitlements`).

## Scope / non-goals

- Only **paid annual** types renew. `monthly` types accrue via `run_accrual`; `none`-period and unpaid types are untouched.
- No proration for mid-year joiners beyond "hire year is handled separately, renewal starts the next year."
- No change to approve/cancel/accrual. No scheduler is added (command is run externally).

## Tests (Review Focus)

- Carryover is capped: prior-remaining 8, cap 5, rate 20, max 30 ⇒ new 25.
- `max_balance` binds: carryover + rate exceeding max ⇒ capped at max.
- No carryover when cap is 0/null ⇒ new == rate.
- Idempotent: a second run in the same year changes nothing.
- Hire-year employees are skipped (renewal only from the year after hire).
- Negative prior balance (allow_negative types) does not carry debt ⇒ carryover floored at 0.
