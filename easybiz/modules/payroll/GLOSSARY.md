# Payroll

The `payroll` module: computes staff pay and posts it to finance. It consumes `hr` Employee data and `timesheets` attendance; it holds no ledger of its own — amounts post to `finance` (AP) and disburse via `payments`.

## Language

**Pay component**:
A named element of pay (basic, allowance, deduction, tax) that composes a payslip.
_Avoid_: Line, item

**Payslip**:
An Employee's computed pay for a period — gross, components, net.
_Avoid_: Payroll (that is the whole module), wage slip

**Pay run**:
A batch computing payslips for a period, which posts the result to finance.
_Avoid_: Cycle, batch
