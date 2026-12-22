# Payroll Slice 5 — Arrears / Back-dated Pay — Design

**Status:** decisions settled; builder-check done (§8); awaiting approval before planning.
**Epic:** Payroll (F2). Builds on slices 1–4 (#168/#169/#170/#171).

## 1. Intent & why
When something affecting an already-paid period changes after the fact — a back-dated salary raise, a corrected component, a late-approved leave, a fixed input — the employee was paid the wrong amount for that period. The immutable paid payslip is **not** rewritten; instead the **difference owed is paid in the current run as a single "Arrears" line**. The user wants this **flexible for any kind of change** — so rather than special-casing *what* changed, the engine **shadow-recomputes each paid period under the current config/data and pays the net difference vs what was actually paid** (user: "whatever is paid"). Automatic at compute, settled at mark-paid (no admin step).

## 2. Goals
- A **pure, non-persisting shadow recompute** of a past paid period's net under current effective config/data (reuses the existing calc; effective dating already picks up back-dated changes).
- At the current run's compute: for each of the employee's **paid** payslips earlier than this period, `delta = shadow_net − settled_net`; sum the **positive** deltas into one **"Arrears" earning line** (added on top of the period's normal pay), whose `resolved_config` lists each source period's `{period_start, paid_net, shadow_net, delta}`.
- **Settle at mark-paid:** record each source period's `settled_net = shadow_net`, so a later run never re-pays the same arrears — and a *further* back-dated change to that period later pays only the new incremental delta.
- Seed an `arrears` marker (earning) component; reserve the `arrears` code. A demo back-dated raise shows an arrears line.

## 3. Non-goals
Overpayment recovery (a *negative* delta — clawing back an over-paid period — is out of scope; v1 pays only positive arrears owed), per-period itemized arrears lines (single line, breakdown in `resolved_config`), arrears across a change of employer/tenant, interest on arrears, tax re-computation of arrears (tax is gated), a configurable cutoff/limit on how far back to recompute (v1 recomputes all the employee's paid periods — typically ≤ a year).

## 4. Constraints (binding)
Money = Decimal NUMERIC(19,4), pay-group rounding, no float; no salary/PII in events/logs/errors. The shadow recompute **must never write to storage** (a paid payslip is immutable). CQRS; `PayrollError`; house style (imports at top incl. migrations, no underscore-prefixed new helpers, enums not literals, DRY seed). Backend tests on real PostgreSQL, serial, **real pytest exit code**. Branch `payroll-arrears` off main; native TDD; no co-author/emoji; user merges; whole-branch review before PR.

## 5. Approaches considered
- **Shadow-recompute-and-diff (chosen).** General over *any* change (salary/component/leave/input) because the shadow uses current effective data; diffs against the stored paid net. Matches the user's "flexible, whatever is paid".
- **Change-driven arrears (rejected).** Detect specific back-dated salary rows and recompute only those — narrower, misses component/leave/input changes the user wants covered.
- **Rewrite the paid payslip (rejected).** Violates immutability + the audit/number/gapless guarantees.

## 6. The design (decided) — diff **entitlement**, not net
The builder-check's central correction: arrears must compare a period's **entitlement** (its earnings minus its *mandatory* deductions), **excluding loan recovery and arrears lines**, on both sides. Net is unsuitable because it embeds loan recovery (a financing schedule, not period pay — and `recover_loans` mutates stored net at pay) and prior arrears top-ups the base shadow doesn't reproduce.

### 6.1 Engine refactor — extract the pure calculator
Split `compute_payslip`'s economically-meaningful block into a pure (write-free; it does read `PayComponent`) function returning in-memory line dicts:
`build_result(computed, order, factor, pay_group, active_loans, as_of) -> (lines, gross, deductions, net)` — proration, rounding, net floor, loan-recovery lines (only when `active_loans`), gross/deductions/net. `compute_payslip` keeps the `atomic()`/advisory-lock/delete/create/save shell around it (plus arrears, §6.3). `build_result` computes the **base** payslip (no arrears) — a shadow never recurses into arrears.
- `shadow_entitlement(employee_id, pay_group, period_start, period_end) -> Decimal` runs the pure prefix (resolve salary/components/inputs/factor/LOP/topo for **that old period's dates**) + `build_result(..., active_loans=[], ...)` and returns its `net` — i.e. earnings − mandatory deductions, **no loans, no arrears**. Never persists; never calls `compute_payslip`.
- `entitlement_of(payslip) -> Decimal` = `Σ line.amount` over the stored payslip's lines **excluding `kind == deduction` loan lines (`component_code == "loan"`) and `component_code == "arrears"`**, earnings positive / mandatory deductions negative — the period's paid entitlement baseline.

### 6.2 Settlement baseline
`Payslip.settled_entitlement` (MONEY, nullable; `None` ⇒ treat as `entitlement_of(payslip)`). Arrears owed for a past paid period = `max(shadow_entitlement − coalesce(settled_entitlement, entitlement_of), 0)`. Tracks how far the period's entitlement has been settled, so paid arrears aren't re-paid and a *further* back-dated change pays only the new increment.

### 6.3 Arrears at compute (`compute_payslip`)
After the base result, before persisting:
- Enumerate the employee's **paid** payslips with `period_start < this period_start` **and within a 12-month lookback** (`period_start >= this period_start − 12 months`; a hard soft-bound on the only unbounded cost, cheap filter).
- For each, `shadow = shadow_entitlement(employee, that.pay_group, that.period_start, that.period_end)`; `delta = max(shadow − coalesce(that.settled_entitlement, entitlement_of(that)), 0)`; collect `{source_payslip_id, period_start, baseline, shadow, delta}` for `delta > 0`.
- If the total > 0: resolve the seeded `arrears` marker via `effective(code="arrears", current as_of)`; **append** one **earning** line to `lines` (`amount = money(total, rounding)`, `resolved_config = {"arrears": [records]}`) and recompute `gross`/`net` from `lines` (don't double-add). Arrears sits on top of the net-floor/loan-cap result (it only increases net).

### 6.4 Settle + reconcile at mark-paid
Mirror `recover_loans` exactly (overlapping unpaid runs can each bake the same delta): in `mark_paid`, for the current payslip's `arrears` line, **re-diff each source at pay time** — `delta_now = max(shadow_entitlement(source) − coalesce(source.settled_entitlement, entitlement_of(source)), 0)` under `select_for_update(source)`; shrink the arrears line to `Σ delta_now`, fix the payslip's `gross`/`net` (and re-aggregate run totals, as loans already do); then set each `source.settled_entitlement = shadow_entitlement(source)`. So whichever run pays first settles; a second run re-diffs to 0 → its arrears line shrinks to 0. Only written at mark-paid, so a rejected run never settles.

### 6.5 Model, migration, seed & demo
- `Payslip.settled_entitlement` (MONEY, nullable, no default). **Migration backfills `settled_entitlement = entitlement_of(payslip)` for every existing PAID payslip**, so changes back-dated *before* this feature shipped (already handled manually) don't surface as surprise arrears on the first run — the feature only acts on changes made after deploy.
- Seed an `arrears` marker `PayComponent` (earning, fixed `{"amount":"0"}`, shown, from 2020-01-01); add `arrears` to `RESERVED_NAMES`.
- Demo: first create + **mark-paid** an October run for a demo employee, then add a back-dated raise (`EmployeeSalary` effective in October), so the November draft run shows an Arrears line. No new frontend (the payslip/run views render the earning line; breakdown in `resolved_config`).

## 7. Left to the builder
Exact `build_result` signature/return; whether `shadow_net` reuses `compute_payslip`'s pure prefix via a shared helper; demo raise amount; `settled_net` migration default (null). Everything in §4 binding; §6 the decided shape.

## 8. Builder-check resolutions (binding)
Three Criticals + two Importants, all folded into §6 (the user's behavior decisions are unchanged):

- **CRITICAL — diff entitlement, not net.** Net embeds loan recovery (not period entitlement; `recover_loans` mutates it) and prior arrears lines the base shadow can't reproduce. Resolved: `shadow_entitlement` runs `build_result(active_loans=[])`; the baseline is `entitlement_of(payslip)` = stored lines excluding loan + arrears lines (§6.1/§6.2).
- **CRITICAL — baseline polluted by prior arrears.** Same fix: `entitlement_of` excludes `component_code=="arrears"`; the shadow is arrears-free (§6.1).
- **CRITICAL — overlapping unpaid runs double-pay.** Resolved: mark-paid **re-diffs and reconciles** the arrears line against live `settled_entitlement` (mirrors `recover_loans`), shrinking it to still-owed before settling (§6.4).
- **IMPORTANT — `build_result` needs `as_of`** (loan-marker resolution); added to the signature. Shadow passes `active_loans=[]` so it skips the marker read (§6.1).
- **IMPORTANT — rollout backfill.** Migration sets `settled_entitlement = entitlement_of` for existing PAID payslips, so pre-deploy back-dated changes don't surface as surprise arrears (§6.5).
- **PERF — 12-month lookback** bounds the per-run shadow recompute (§6.3).
- Verified sound: recursion terminates (arrears only in `compute_payslip`, never `build_result`); shadow never clobbers/locks a paid payslip (different `period_start` key, shadow never calls `compute_payslip`); a rejected run never settles (`settled_entitlement` written only at mark-paid); loan lines read-only at compute.
