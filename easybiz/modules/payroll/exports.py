import csv
import io
from decimal import Decimal

from easybiz.core.contracts import EmployeePayDetails, EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.payroll import queries
from easybiz.modules.payroll.enums import PaymentMethod
from easybiz.modules.payroll.models import PayRun

# Bank file: employee + bank number + net, for a bank transfer instruction.
BANK_HEADER = ["employee_no", "employee_name", "bank_name", "account_title", "account_number", "iban", "net"]
# Cash sheet: a payout roster to sign off against (cash / cheque payees).
CASH_HEADER = ["employee_no", "employee_name", "method", "net", "signature"]
JOURNAL_HEADER = ["kind", "total"]


def employee_label(provider, employee_id) -> tuple[str, str]:
    info = provider.get(employee_id)
    return (info.number, info.full_name) if info else (str(employee_id), "")


def primary_account(details):
    """The flagged-primary approved account, else the first approved one; None if unbanked."""
    if details is None or not details.accounts:
        return None
    for account in details.accounts:
        if account.is_primary:
            return account
    return details.accounts[0]


def bank_file_csv(run: PayRun) -> str:
    provider = capabilities.get(EmployeeProvider)
    pay = capabilities.get(EmployeePayDetails)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(BANK_HEADER)
    for slip in queries.run_payslips(run):
        if slip.payment_method != PaymentMethod.BANK_TRANSFER:
            continue
        account = primary_account(pay.get(slip.employee_id))
        if account is None:
            continue
        number, name = employee_label(provider, slip.employee_id)
        writer.writerow(
            [number, name, account.bank_name, account.account_title, account.account_number, account.iban, str(slip.net)]
        )
    return buf.getvalue()


def cash_sheet_csv(run: PayRun) -> str:
    provider = capabilities.get(EmployeeProvider)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(CASH_HEADER)
    for slip in queries.run_payslips(run):
        if slip.payment_method == PaymentMethod.BANK_TRANSFER:
            continue
        number, name = employee_label(provider, slip.employee_id)
        writer.writerow([number, name, slip.payment_method, str(slip.net), ""])
    return buf.getvalue()


def journal_summary_csv(run: PayRun) -> str:
    totals: dict[str, Decimal] = {}
    for slip in queries.run_payslips(run):
        for line in slip.lines.all():
            totals[line.kind] = totals.get(line.kind, Decimal(0)) + line.amount
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(JOURNAL_HEADER)
    for kind, total in sorted(totals.items()):
        writer.writerow([kind, str(total)])
    return buf.getvalue()
