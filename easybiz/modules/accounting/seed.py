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


def seed_defaults():
    """Idempotent defaults for a freshly enabled accounting tenant."""
    numbering.register_defaults(_NUMBER_SEQUENCES)
