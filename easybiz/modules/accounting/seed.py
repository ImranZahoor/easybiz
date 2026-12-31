from datetime import date

from easybiz.core.numbering import service as numbering

_NUMBER_SEQUENCES = [
    {"doc_type": "journal", "format": "JV-{YYYY}-{SEQ}", "padding": 5, "reset_period": "yearly", "gapless": True},
]

# A minimal starter chart applied to each new company (code, name, type, control_type). Generic enough
# for any tenant; tenants extend it. The payroll posting rule references 2000/2100/2200/5000/5100.
STARTER_CHART = [
    ("1000", "Cash", "asset", "cash"),
    ("1100", "Bank", "asset", "bank"),
    ("1200", "Trade receivables", "asset", "receivable"),
    ("2000", "Salaries payable", "liability", "none"),
    ("2100", "Statutory deductions payable", "liability", "none"),
    ("2200", "Employer contributions payable", "liability", "none"),
    ("2300", "Trade payables", "liability", "payable"),
    ("3000", "Share capital", "equity", "none"),
    ("3900", "Retained earnings", "equity", "none"),
    ("4000", "Sales", "income", "none"),
    ("5000", "Salary expense", "expense", "none"),
    ("5100", "Employer contributions expense", "expense", "none"),
]


# Maps the payroll dept-totals payload (spec p12) to the salary journal: expense (by dept) debited,
# statutory/employer payables + net salary payable credited. Balances by construction.
_PAYROLL_SALARY_TEMPLATES = [
    {"account": "5000", "side": "debit", "amount": "gross", "foreach": "departments",
     "dimensions": {"dept": "department_id"}, "memo": "Salary expense"},
    {"account": "5100", "side": "debit", "amount": "employer_contributions", "foreach": "departments",
     "dimensions": {"dept": "department_id"}, "memo": "Employer contributions"},
    {"account": "2100", "side": "credit", "amount": "amount", "foreach": "deductions",
     "dimensions": {"code": "code"}, "memo": "Employee deductions payable"},
    {"account": "2200", "side": "credit", "amount": "amount", "foreach": "employer_liabilities",
     "dimensions": {"code": "code"}, "memo": "Employer contributions payable"},
    {"account": "2000", "side": "credit", "amount": "net_pay", "memo": "Salaries payable"},
]


def seed_defaults():
    """Idempotent defaults for a freshly enabled accounting tenant."""
    from easybiz.modules.accounting.models import PostingRule

    numbering.register_defaults(_NUMBER_SEQUENCES)
    if not PostingRule.objects.filter(event="payroll.run.completed").exists():
        PostingRule.objects.create(
            event="payroll.run.completed", company=None, effective_from=date(2000, 1, 1),
            line_templates=_PAYROLL_SALARY_TEMPLATES, conditions={"memo": "Payroll salary journal"})
