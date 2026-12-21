# Payroll Slice 4 — Loans / Advances + Deduction Cap — Design

**Status:** decisions settled; builder-check done (§8); awaiting approval before planning.
**Epic:** Payroll (F2). Builds on Slice 1 (engine #168), Slice 2 (run lifecycle #169), Slice 3 (LOP + net floor #170).

## 1. Intent & why
Employees take **loans or salary advances** recovered by a fixed **installment deducted from each pay run** until the balance clears. Each recovery is a visible payslip line that decrements an outstanding balance. When a period can't afford the full installment, the shortfall **carries forward** (the loan just takes longer). A configurable **deduction cap** (max % of gross) protects take-home: loan recovery is throttled to keep total deductions under the cap, the remainder carrying forward. (User decisions: fixed installment; carry forward; yes to the % cap.)

## 2. Goals
- **`EmployeeLoan`** model: employee, principal, installment, outstanding balance, currency, number, status (active/closed), optional note. CRUD (create/list/close) via CQRS + API + a Loans admin screen.
- **Recovery at compute:** the engine generates a deduction line per active loan = `min(installment, balance, room)`, where `room` = the deduction cap's remaining headroom after mandatory deductions. **Compute never mutates loan balances** (a draft run recomputes freely).
- **Finalize at mark-paid:** when a run is marked paid, each payslip's loan lines decrement their loan's balance by the amount actually collected; a loan reaching 0 is closed. This is the single, idempotent state mutation.
- **Deduction cap:** `PayGroup.max_deduction_pct` (default `1.00`); total deductions ≤ `max_deduction_pct × gross`. Loan recovery fills only the room under the cap; the uncollected part carries forward.
- Demo: a loan for a demo employee so a recovery line shows; no tax (still gated).

## 3. Non-goals
Interest/amortization schedules (flat principal recovery only), loan approval workflow (a later enhancement — loans are created by payroll_admin directly), employer-side accounting entries beyond the existing journal, tax, arrears/back-dated recompute, min-wage absolute floor (the % cap + existing net floor are the protections here).

## 4. Constraints (binding)
Money = Decimal NUMERIC(19,4), pay-group rounding, no float; no salary/PII in events/logs/errors. CQRS; `PayrollError`; API gated by `auth=perm("payroll.loan.…")`; DTOs `…Fields/In/Params/Out`. Cross-module by UUID. House style (imports at top incl. migrations, no underscore-prefixed new helpers, enums not literals, DRY seed). Backend tests on real PostgreSQL, serial, **real pytest exit code** (not a piped `echo $?`). Branch `payroll-loans` off main; native TDD; no co-author/emoji; user merges. Security review (loan balances are financial, but no new secret/PII surface) folded into the whole-branch review.

## 5. Approaches considered
- **Engine-generated loan lines from `EmployeeLoan` records (chosen).** Loans are per-employee stateful records, not structure components, so a formula component can't express them. The engine appends a deduction line per active loan, throttled by the cap, using a seeded `loan` marker `PayComponent` for the required `component_version_id` and recording the loan id in the line's `resolved_config`.
- **Balance decrement at compute (rejected).** A draft run recomputes repeatedly; decrementing at compute would double-count. Decrement only at **mark-paid**.
- **Interest/amortization (rejected for v1).** Flat installment recovery; interest is a later enhancement.
- **Loan approval workflow (deferred).** v1 loans are created directly by payroll_admin; routing a loan through the workflow engine is a later add.

## 6. The design (decided)
### 6.1 Model (migration 0006)
`EmployeeLoan`: `id`, `number` (numbering `payroll_loan`, fast), `employee_id` (UUID), `principal` MONEY, `installment` MONEY, `balance` MONEY (starts = principal), `currency`, `status` (`LoanStatus`: `active`/`closed`), `note`, `created_by`, `created_at`. `LoanStatus` enum.

### 6.2 Deduction cap
`PayGroup.max_deduction_pct` DecimalField (default `Decimal("1.00")` = 100% = the existing net floor). **Validated `0 < pct ≤ 1`** in create/update pay-group (a >1 cap would let loans exceed gross). Total deductions (mandatory + loans) are kept ≤ `max_deduction_pct × gross`.

### 6.3 Engine (`compute_payslip`) — splice precisely
Loan lines are appended **after** the Slice-3 net-floor loop (so they aren't re-floored against the mandatory-exhausted `available`) and **before** the persist/sum loop (so they're written and counted in `total_deductions`/`net`); their `sequence` continues past `len(order)`.
- `mandatory_deductions` = sum of the **post-floor** deduction line amounts.
- `cap_room = max(money(max_deduction_pct × gross, pay_group.rounding) − mandatory_deductions, Decimal(0))`, then **defensively** `cap_room = min(cap_room, gross − mandatory_deductions)` so net can never go negative even if validation is bypassed.
- Resolve the seeded `loan` marker `PayComponent` by `effective(code="loan", as_of)`; if absent, `raise PayrollError` (it is seeded on enable).
- For each **active** loan (stable order `created_at`, then `number`): `collect = min(loan.installment, loan.balance, cap_room)`; if `collect > 0`, append a deduction `PayslipLine` (component_version = marker id, `amount = money(collect, pay_group.rounding)`, `resolved_config = {"loan_id","loan_number","balance_before"}`); `cap_room -= collect`.
- **No balance write at compute** (a draft recomputes freely against the undecremented balance).

### 6.4 Finalize (`mark_paid`) — reconcile against the live balance
Inside the existing `mark_paid` atomic (run row already locked): for each payslip loan line (filter `component_code == "loan"`, read `resolved_config.loan_id`), `loan = EmployeeLoan.objects.filter(id=loan_id).select_for_update().first()`; skip if None (defensive — close only, no delete).
- **`collected = min(line.amount, loan.balance)`** — reconcile, because compute read a possibly stale balance (two runs for the same group over different periods can both sit in DRAFT and both schedule a full installment; whichever is paid first decrements, and the later one must collect only the remaining balance, not over-collect the last installment).
- If `collected != line.amount`: set the line `amount = collected` and recompute this payslip's `total_deductions`/`net` (net rises by the uncollected difference). Finalizing the real collection at pay time is correct — you never over-deduct.
- `loan.balance -= collected`; if `balance <= 0`, `balance = 0`, `status = CLOSED`. Save.
Idempotent because `mark_paid` is once-per-run (status guard + row lock); loan rows lock after the run row (consistent order, no deadlock).

### 6.5 Commands / queries / API
`create_loan(Params)` (balance = principal, numbered, status active), `close_loan(loan_id, actor)` (manual early close), `list_loans(employee_id=None)`, `loan(id)`. API under `/payroll/loans` gated by `payroll.loan.read` / `payroll.loan.manage`; add those perms + grant to `payroll_admin`; a menu entry. DTOs in `types.py`.

### 6.6 Seed & demo
`seed.py`: seed the `loan` marker `PayComponent` (deduction, method `fixed` with `config={"amount":"0"}`, `shown_on_payslip=True`) — a label holder for engine-generated loan lines, never placed in a structure. Register the `payroll_loan` number sequence. `seed_payroll_demo`: create one active `EmployeeLoan` for a demo employee so the Nov draft run shows a recovery line.

### 6.7 Frontend
A **Loans** admin screen (`routes/payroll/Loans.tsx`): DataGrid (employee, principal, installment, balance, status) + a SidePanel to create a loan + a Close action. Loan recovery lines already render on the payslip/run views (deduction lines) — no change there. Route + nav entry.

## 7. Left to the builder
Exact DTO fields; loan line ordering under the cap when multiple loans; the demo loan amount; whether `close_loan` requires zero balance (no — allow manual early close, status=closed). Everything in §4 binding; §6 the decided shape.

## 8. Builder-check resolutions (binding)
Two STOP-worthy items (both correctness, not new product decisions) + minors, all resolved:

- **Over-collection across overlapping unpaid runs → reconcile at mark-paid** (§6.4). Two runs for the same group over different periods can both sit in DRAFT and both schedule a full installment against the stale balance; `mark_paid` now collects `min(line.amount, live balance)`, adjusts the line + net, and decrements by the real amount — so the last installment is never double-collected and the balance never goes negative.
- **Unbounded `max_deduction_pct` → validate `(0,1]` + engine defensively floors `cap_room` at `gross − mandatory`** (§6.2/§6.3), so loans can never drive net negative.
- **`money(collect, pay_group.rounding)`** (currency step, not the 4dp default) — §6.3.
- **Splice ordering** in `compute_payslip` (loans after the net-floor loop, before persist; mandatory summed post-floor; sequence continues) — §6.3.
- **Marker component**: fetched by `effective(code="loan", as_of)`, seeded from an early date, raise if missing; identified at mark-paid by `component_code == "loan"` + `resolved_config.loan_id`; defensive `filter(...).first()` lookup — §6.3/§6.4.
- Verified sound (no action): `mark_paid` once-per-run (status guard + row lock); loan-lock-after-run-lock ordering (no deadlock); zero-collect emits no line (carries forward); `close_loan` early-close allowed; numbering `payroll_loan` must be registered in `_NUMBER_SEQUENCES`.
