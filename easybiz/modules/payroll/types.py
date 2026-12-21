from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from ninja import Schema

from easybiz.modules.payroll.enums import PaymentMethod, SalaryBasis

# --- Pay components ----------------------------------------------------------


class ComponentFields(Schema):
    code: str
    name: str
    kind: str
    method: str
    config: dict = {}
    prorated: bool = False
    taxable: bool = False
    shown_on_payslip: bool = True
    limits: dict = {}
    effective_from: date
    effective_to: date | None = None


class CreateComponentParams(ComponentFields):
    actor_id: UUID


class UpdateComponentParams(ComponentFields):
    actor_id: UUID
    component_id: UUID


# --- Salary structures -------------------------------------------------------


class StructureComponentIn(Schema):
    component_code: str
    order: int = 0
    config_override: dict = {}


class StructureFields(Schema):
    code: str
    name: str
    effective_from: date
    effective_to: date | None = None
    components: list[StructureComponentIn] = []


class CreateStructureParams(StructureFields):
    actor_id: UUID


class UpdateStructureParams(StructureFields):
    actor_id: UUID
    structure_id: UUID


# --- Pay groups --------------------------------------------------------------


class PayGroupFields(Schema):
    code: str
    name: str
    frequency: str = "monthly"
    proration: str = "calendar_days"
    hours_per_day: Decimal = Decimal("8")
    rounding: Decimal = Decimal("0.01")


class CreatePayGroupParams(PayGroupFields):
    actor_id: UUID


class UpdatePayGroupParams(PayGroupFields):
    actor_id: UUID
    pay_group_id: UUID


# --- Employee salaries -------------------------------------------------------


class SalaryFields(Schema):
    employee_id: UUID
    effective_from: date
    effective_to: date | None = None
    structure_id: UUID | None = None
    pay_group_id: UUID | None = None
    basis: str = SalaryBasis.BASIC.value
    payment_method: str = PaymentMethod.BANK_TRANSFER.value
    amount: Decimal
    overrides: dict = {}
    currency: str = "PKR"


class CreateSalaryParams(SalaryFields):
    actor_id: UUID


class UpdateSalaryParams(SalaryFields):
    actor_id: UUID
    salary_id: UUID


# --- Pay runs ----------------------------------------------------------------


class RunFields(Schema):
    pay_group_id: UUID
    period_start: date
    period_end: date


class CreateRunParams(RunFields):
    actor_id: UUID
