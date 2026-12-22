# Payroll Slice 4 — Loans / Advances + Deduction Cap — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native). Steps use `- [ ]`.

**Goal:** Employee loans/advances recovered by a fixed per-run installment (carry-forward on shortfall), throttled by a configurable max-deduction % cap; balance mutates only at mark-paid, reconciled against the live balance.

**Spec:** `docs/superpowers/specs/2026-12-22-payroll-slice4-loans-design.md` (§4 binding, §6 shape, §8 resolutions).

## Global Constraints
Money = Decimal NUMERIC(19,4), pay-group rounding, no float; no salary/PII in events/logs/errors. CQRS; `PayrollError`; API gated by `auth=perm("payroll.loan.…")`; DTOs `…Fields/In/Params/Out`. House style (imports at top incl. migrations, no underscore-prefixed new helpers, enums not literals, DRY seed). Backend tests on real PostgreSQL, serial, **real pytest exit code** (`pytest …; EXIT=$?`, never a piped `echo $?`). Branch `payroll-loans` off main; native TDD; no co-author/emoji; user merges.

## Review Focus
- Two runs (same group, different periods) both in draft each schedule a full installment; whichever is paid first decrements, the later collects only the remaining balance (no double-collect, no negative balance). → Task 5.
- A period that can't afford the full installment collects what fits under the cap; the rest carries forward (balance only reduced by collected, at pay). → Tasks 4 & 5.
- `max_deduction_pct` mis-set >1 (or a huge installment) never drives net negative (validation + engine floor). → Tasks 3 & 4.
- A loan closed between compute and pay doesn't crash mark_paid. → Task 5.
- Loan marker component never evaluated as a structure component; loan lines carry `loan_id`. → Task 4.

---

## Task 1: Models — EmployeeLoan, LoanStatus, PayGroup.max_deduction_pct (migration 0006)
**Files:** Modify `payroll/enums.py`, `payroll/models.py`; Create `payroll/migrations/0006_loans.py`. Test: `tests/test_payroll_loanmodel.py`.
**Produces:** `LoanStatus(ACTIVE,CLOSED)`; `EmployeeLoan(id, number, employee_id, principal, installment, balance, currency, status, note, created_by, created_at)`; `PayGroup.max_deduction_pct = DecimalField(max_digits=5, decimal_places=2, default Decimal("1.00"))`.
- [ ] Failing test: create a loan (defaults status ACTIVE, balance set); PayGroup has max_deduction_pct default 1.00.
- [ ] Run → fail. Implement enum + model + fields. `makemigrations payroll` → rename `0006_loans.py`; `--check` clean.
- [ ] Run → pass. Commit `feat(payroll): EmployeeLoan model + max_deduction_pct (migration 0006)`.

## Task 2: Seed loan marker + numbering
**Files:** Modify `payroll/seed.py`; Create `payroll/migrations/0007_seed_loan.py`. Test: `tests/test_payroll_seed.py` (extend).
**Produces:** `_NUMBER_SEQUENCES += {"doc_type":"payroll_loan","format":"LN-{YYYY}-{SEQ}","padding":4,"reset_period":"yearly"}`; seed a `loan` marker `PayComponent` (deduction, method fixed, `config={"amount":"0"}`, shown, effective 2020-01-01) when-empty; migration calls `seed_defaults()`.
- [ ] Failing test: after provision, a `loan` component exists (count 1) + `payroll_loan` sequence resolves (`numbering.next_number("payroll_loan")` works); idempotent.
- [ ] Run → fail. Implement. Commit `feat(payroll): seed loan marker component + payroll_loan numbering`.

## Task 3: Loan CRUD + perms + pay-group cap validation
**Files:** Modify `payroll/commands.py`, `payroll/queries.py`, `payroll/types.py`, `payroll/manifest.json`; Create `payroll/migrations/0008_loan_perms_grant.py`. Test: `tests/test_payroll_loan_commands.py`.
**Produces:** perms `payroll.loan.read|manage` (manifest) granted to `payroll_admin` (manifest role + the manage/read in the role list); menu "Loans" `/payroll/loans` (payroll.loan.read). `create_loan(CreateLoanParams)` (balance=principal, numbered `payroll_loan`, status ACTIVE), `close_loan(loan_id, actor)` (status CLOSED, any balance), `list_loans(employee_id=None)`, `loan(id)`. **Validate** `0 < max_deduction_pct <= 1` in `create_pay_group`/`update_pay_group` (`PayrollError` 422 otherwise).
- [ ] Failing tests: create_loan sets balance=principal+ACTIVE+number; close_loan → CLOSED; create_pay_group with pct=1.5 → PayrollError; pct=0.5 ok. (Perms/menu assertion can extend test_payroll_manifest.)
- [ ] Run → fail. Implement (manifest perms/role/menu; data migration grant not needed if declared in manifest role — perms are payroll-owned, so declare in the `payroll_admin` role directly). Commit `feat(payroll): loan CRUD + cap validation + perms`.

## Task 4: Engine — loan recovery lines + cap (compute)
**Files:** Modify `payroll/engine.py`. Test: `tests/test_payroll_loan_engine.py`.
**Produces:** after the net-floor loop, before persist: `mandatory = sum(post-floor deductions)`; `cap_room = min(max(money(pct*gross,rounding) - mandatory, 0), gross - mandatory)`; resolve `loan` marker via `effective(code="loan", as_of)` (raise PayrollError if missing); for each ACTIVE loan (order created_at, number): `collect = min(installment, balance, cap_room)`; if >0 append deduction line (marker version, `money(collect, rounding)`, `resolved_config={loan_id,loan_number,balance_before}`), `cap_room -= collect`; count into total_deductions/net. **No balance write.**
- [ ] Failing tests: one active loan, affordable → recovery line = installment, net reduced; cap (pct=0.5) throttles to room, remainder not collected; installment > balance → collect = balance; two loans share the room in order; a mis-set cap can't make net negative (engine floor). Balance unchanged after compute.
- [ ] Run → fail. Implement. Commit `feat(payroll): loan recovery lines under the deduction cap`.

## Task 5: mark_paid — reconcile + decrement balance
**Files:** Modify `payroll/commands.py` (mark_paid). Test: `tests/test_payroll_loan_lifecycle.py`.
**Produces:** in mark_paid's atomic, per payslip loan line (`component_code=="loan"`): `loan = EmployeeLoan.filter(id=loan_id).select_for_update().first()`; skip None; `collected = min(line.amount, loan.balance)`; if `collected != line.amount` update line.amount + recompute payslip total_deductions/net; `loan.balance -= collected`; if `<=0` balance=0, status=CLOSED.
- [ ] Failing tests: full lifecycle (create loan → run compute/submit/approve/mark_paid → balance decremented by installment); carry-forward (cap throttles → balance reduced only by collected); **overlapping runs** (two periods both draft each schedule full installment on a near-final balance → first paid decrements, second reconciles to remaining, balance hits 0 not negative, second payslip net adjusted up); loan closed before pay → mark_paid skips, no crash; loan reaching 0 → CLOSED.
- [ ] Run → fail. Implement. Commit `feat(payroll): loan balance finalize + reconcile at mark-paid`.

## Task 6: API + DTOs
**Files:** Modify `payroll/api.py`, `payroll/types.py`. Test: `tests/test_payroll_loan_api.py`.
**Produces:** `/payroll/loans` GET (read) list, POST (manage) create, `POST /loans/{id}/close` (manage); `LoanOut`/`LoanIn`. Gated by perms.
- [ ] Failing tests: unpermitted → 403; admin creates a loan (201) + lists it; close → CLOSED. Run → fail. Implement. Commit `feat(payroll): loan API + DTOs`.

## Task 7: Demo loan
**Files:** Modify `payroll/management/commands/seed_payroll_demo.py`. Test: `tests/test_payroll_demo_seed.py` (extend).
**Produces:** one active `EmployeeLoan` for a demo employee (e.g. E4) so the Nov draft run shows a recovery line.
- [ ] Failing test: after demo seed, that employee's draft-run payslip has a `loan` recovery line > 0. (Component count expectation updates: +1 for the seeded `loan` marker.) Run → fail. Implement. Commit `feat(payroll): demo seeds an employee loan`.

## Task 8: Frontend — Loans screen + schema/client
**Files:** refresh-schema + generate; `routes/payroll/{Loans.tsx,Loans.test.tsx}`, `payrollAdmin.ts` (loan hooks), `app/routes.tsx`, `app/menuToNav.ts`.
**Produces:** a Loans DataGrid + SidePanel create form + Close action; route + PAYROLL-group nav entry (`/payroll/loans`).
- [ ] Regen client (openapi + orval). Failing vitest: list renders a loan + "New loan" action; create submits via mutateAsync. Run → fail. Implement + shell typecheck clean. Commit `feat(payroll-ui): loans admin screen`.

## Task 9: Regression + review + PR
- [ ] Full payroll + hr-leave + module_system suite, **real exit code**, scan FAILED (ignore only the two known pre-existing: test_iam_service::test_menu_for_filters_by_permission, test_timesheets_summary_api::test_week_summary_totals_and_days). Refresh openapi snapshot committed (Task 8).
- [ ] Fresh Opus whole-branch review → fix Critical/Important with TDD → PR (user merges).
