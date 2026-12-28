# Payroll statutory golden payslips — design

## Intent & why
The payroll engine (tax + EOBI + PF) is built and unit-tested, but the seeded PK tax year is **provisional + inactive** — nobody has confirmed the numbers are legally correct, so real payroll can't run. "Golden payslips" close that gap: a few **real Pakistan TY2026 scenarios** with every line hand-computed and asserted end-to-end against the engine, so (a) the maths is provably correct and locked against regressions, and (b) an accountant can confirm/adjust a short, concrete list of numbers to sign off go-live.

The existing `test_payroll_golden.py` only exercises **earnings/proration** (no statutory, 0 deductions). This adds the **statutory** golden.

## Researched reference values (TY2026 = 1 Jul 2025 – 30 Jun 2026)
Confirmed against public sources (Finance Act 2025 / FBR):
- **Salaried income-tax slabs** (annual): 0 → 600k = 0% · 600k–1.2M = 1% over 600k · 1.2M–2.2M = 6,000 + 11% · 2.2M–3.2M = 116,000 + 23% · 3.2M–4.1M = 346,000 + 30% · >4.1M = 616,000 + 35%; **9% surcharge** over 10M. → **exactly the seeded `_PK_SLABS`** (no change needed).
- **EOBI**: employer 5% + employee 1% of the **minimum wage = Rs 40,000** for 2025-26 (Punjab/Sindh/KPK) → employer Rs 2,000, employee Rs 400/month. The seed had the old **Rs 37,000** → **corrected to 40,000**.
- **Provident Fund**: company-discretionary; seed uses 8.33% basic (employee + employer) — illustrative, left as-is.

## Method (verified in `tax.py` / `engine.py`)
Income tax is **cumulative averaging**. For an employee's first period of the tax year (no prior YTD): `monthly = round( slab_tax(12 × monthly_taxable) / 12 )`. EOBI/PF via `scheme_amounts` (base × rate, rounded to the rupee). Employer contributions are cost lines, excluded from net.

## Golden scenarios (month 1, full period, single taxable `basic` component)
| Monthly basic | Annual | Income tax/mo | EOBI ee | PF ee (8.33%) | Net |
|---|---|---|---|---|---|
| 45,000 | 540,000 | **0** (no tax line) | 400 | 3,749 | 40,851 |
| 100,000 | 1,200,000 | 500 | 400 | 8,330 | 90,770 |
| 250,000 | 3,000,000 | 25,000 | 400 | 20,825 | 203,775 |

(Employer EOBI 2,000 + PF = basic×8.33% appear as employer-contribution lines, not in net.)

## Build
1. Correct the EOBI seed base 37,000 → 40,000 (+ a data migration bumping existing provisional rows).
2. Add statutory golden tests to `test_payroll_golden.py`: provision hr+payroll (seeds the inactive PK set + schemes + markers), **activate** the PK rule set and enable eobi/pf (what an accountant sign-off does), run each scenario in Jul 2025, assert every line + gross/deductions/net against the table above.

## Non-goals
- Not flipping the shipped seed to `active=True` — activation stays an explicit accountant-gated step.
- Not a payslip PDF/format (display concern, separate).
- Multi-period cumulative-averaging reconciliation is covered by `test_payroll_tax_cumulative`; these goldens are single-period representative cases.

## Sign-off note
These three rows are what an accountant confirms (or corrects by ±a rupee on PF rounding / EOBI base). Once confirmed, flip the seeded PK rule set + schemes to active.
