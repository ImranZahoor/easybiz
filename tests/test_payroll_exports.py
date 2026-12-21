import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee, EmployeeBankAccount
from easybiz.modules.payroll import commands, exports
from easybiz.modules.payroll.enums import PaymentMethod
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    SalaryStructure,
    StructureComponent,
)
from easybiz.modules.payroll.types import CreateRunParams

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _setup():
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "50000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    g = PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"))
    return s, g


def _member(group, structure, no, method, banked):
    emp = Employee.objects.create(employee_no=no, first_name=no, last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=structure,
                                  pay_group=group, amount=Decimal("50000"), payment_method=method.value)
    if banked:
        EmployeeBankAccount.objects.create(employee=emp, bank_name="MyBank", account_title=no,
                                           account_number="ACC-" + no, is_primary=True, is_approved=True)
    return emp


def test_exports_split_bank_cash_and_journal(synced, provision):
    tenant = provision(slug="px1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        s, g = _setup()
        banked = _member(g, s, "BANK", PaymentMethod.BANK_TRANSFER, banked=True)
        cash = _member(g, s, "CASH", PaymentMethod.CASH, banked=False)
        run = commands.create_run(CreateRunParams(actor_id=uuid.uuid4(), pay_group_id=g.id, period_start=PS, period_end=PE))
        commands.compute_run(run, uuid.uuid4())
        run.refresh_from_db()

        bank = exports.bank_file_csv(run)
        assert "ACC-BANK" in bank and "BANK" in bank and "CASH" not in bank

        sheet = exports.cash_sheet_csv(run)
        assert "CASH" in sheet and "ACC-BANK" not in sheet

        journal = exports.journal_summary_csv(run)
        # earnings-only run: the single "earning" total equals run gross (2 x 50000).
        assert "earning" in journal and str(run.gross) in journal and run.gross == Decimal("100000.0000")
