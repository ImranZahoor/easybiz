# Payroll Slice 6 — Per-run Payment-method Override — Short Design

**Status:** small change (the slice-2 deferral); awaiting approval.
**Epic:** Payroll (F2). Builds on slices 1–5.

## Intent
Slice 2 snapshots each payslip's `payment_method` from the employee's salary at compute and showed it **read-only** in the run detail (ledgered deferral). This closes that: an admin can **override a payslip's payment method while its run is in draft** — e.g. pay a new joiner with no bank account in **cash** this period without changing their standing salary method. Submit already blocks a `bank_transfer` payee with no approved account, so overriding to cash is the escape hatch.

## Design (decided)
- **Command** `set_payslip_payment_method(payslip_id, method, actor_id) -> Payslip`: load the payslip; it must belong to a **draft** run (`pay_run.status == DRAFT`, else `PayrollError(409)` — a submitted/paid payslip's method is fixed); `method` must be a valid `PaymentMethod` (else `PayrollError(422)`); set + save `payment_method`; `audit.record`.
- **API** `POST /payslips/{payslip_id}/payment-method` body `{payment_method}`, gated `auth=perm("payroll.run.manage")`, returns `PayslipOut`.
- **Frontend** `PayRunDetail`: the payment-method column becomes an inline `Select` **when the run is draft** (read-only chip otherwise); on change → the mutation + refetch. (Flagging a `bank_transfer` member with no account stays the submit-time error.)
- No model/migration change (`Payslip.payment_method` exists); no new permission (reuses `payroll.run.manage`).

## Non-goals
Changing method on a submitted/approved/paid run; bulk method change; a standing per-employee default beyond the existing salary field.

## Constraints
Money/house-style/CQRS/`PayrollError` as the module already enforces; `auth=perm(...)`; backend tests on real PostgreSQL (real exit code); branch `payroll-payment-method` off main; native TDD; user merges; whole-branch review before PR. No separate builder-check (small, self-contained change).
