import datetime
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.contracts import LeaveCheck
from easybiz.core.kernel import extensions
from easybiz.modules.hr.commands import HrBuiltinLeaveValidator, HrError, run_leave_validators
from easybiz.modules.hr.models import Employee, LeaveBalance, LeaveType


def _mk_employee(**over):
    body = {
        "employee_no": "E-001",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": datetime.date(2026, 1, 15),
    }
    body.update(over)
    return Employee.objects.create(**body)


def _mk_leave_type(**over):
    body = {"code": "ANNUAL", "name": "Annual", "is_active": True, "allow_negative": False}
    body.update(over)
    return LeaveType.objects.create(**body)


def _check(**over):
    body = {
        "employee_id": "99999999-9999-9999-9999-999999999999",
        "employee_user_id": None,
        "leave_type_code": "ANNUAL",
        "start_date": datetime.date(2026, 6, 1),
        "end_date": datetime.date(2026, 6, 2),
        "working_days": Decimal("2"),
        "phase": "request",
        "actor_id": None,
    }
    body.update(over)
    return LeaveCheck(**body)


class _Dummy:
    def __init__(self, messages):
        self.messages = messages

    def validate(self, check):
        return list(self.messages)


def test_wiring_hr_enabled_includes_builtin(synced, provision):
    tenant = provision("hrlv1", modules=("hr",))
    with tenant_context(tenant):
        contributors = extensions.contributors("hr.leave_validators")
        assert any(isinstance(c, HrBuiltinLeaveValidator) for c in contributors)


def test_wiring_hr_disabled_returns_empty(synced, provision):
    tenant = provision("hrlv2", modules=())
    with tenant_context(tenant):
        assert extensions.contributors("hr.leave_validators") == []


def test_terminated_employee_request_phase(synced, provision):
    tenant = provision("hrlv3", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk_employee(status="terminated", termination_date=datetime.date(2026, 2, 1))
        _mk_leave_type()
        check = _check(employee_id=employee.id, phase="request")
        issues = HrBuiltinLeaveValidator().validate(check)
        assert any("terminated" in m for m in issues)


def test_unknown_leave_type_request_phase(synced, provision):
    tenant = provision("hrlv4", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk_employee()
        check = _check(employee_id=employee.id, leave_type_code="NOPE", phase="request")
        issues = HrBuiltinLeaveValidator().validate(check)
        assert "leave type unavailable" in issues


def test_inactive_leave_type_request_phase(synced, provision):
    tenant = provision("hrlv5", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk_employee()
        _mk_leave_type(is_active=False)
        check = _check(employee_id=employee.id, phase="request")
        issues = HrBuiltinLeaveValidator().validate(check)
        assert "leave type unavailable" in issues


def test_zero_working_days_request_phase(synced, provision):
    tenant = provision("hrlv6", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk_employee()
        _mk_leave_type()
        check = _check(employee_id=employee.id, working_days=Decimal("0"), phase="request")
        issues = HrBuiltinLeaveValidator().validate(check)
        assert "no working days in range" in issues


def test_valid_request_phase_check_has_no_issues(synced, provision):
    tenant = provision("hrlv7", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk_employee()
        _mk_leave_type()
        check = _check(employee_id=employee.id, phase="request")
        assert HrBuiltinLeaveValidator().validate(check) == []


def test_self_approval_rejected(synced, provision):
    tenant = provision("hrlv8", modules=("hr",))
    with tenant_context(tenant):
        user_id = "11111111-1111-1111-1111-111111111111"
        employee = _mk_employee(user_id=user_id)
        _mk_leave_type()
        check = _check(
            employee_id=employee.id,
            employee_user_id=user_id,
            actor_id=user_id,
            phase="approve",
        )
        issues = HrBuiltinLeaveValidator().validate(check)
        assert "approver cannot be the requester" in issues


def test_insufficient_balance_rejected(synced, provision):
    tenant = provision("hrlv9", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk_employee()
        lt = _mk_leave_type(allow_negative=False)
        LeaveBalance.objects.create(
            employee=employee, leave_type=lt, year=2026, balance=Decimal("1.0")
        )
        check = _check(
            employee_id=employee.id,
            working_days=Decimal("2.0"),
            phase="approve",
        )
        issues = HrBuiltinLeaveValidator().validate(check)
        assert "insufficient leave balance" in issues


def test_insufficient_balance_allowed_when_allow_negative(synced, provision):
    tenant = provision("hrlv10", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk_employee()
        lt = _mk_leave_type(allow_negative=True)
        LeaveBalance.objects.create(
            employee=employee, leave_type=lt, year=2026, balance=Decimal("1.0")
        )
        check = _check(
            employee_id=employee.id,
            working_days=Decimal("2.0"),
            phase="approve",
        )
        issues = HrBuiltinLeaveValidator().validate(check)
        assert issues == []


def test_fan_out_aggregates_dummy_contributor(synced, provision):
    tenant = provision("hrlv11", modules=("hr",))
    extensions.register("hr.leave_validators", _Dummy(["nope"]), "hr")
    with tenant_context(tenant):
        employee = _mk_employee()
        _mk_leave_type()
        check = _check(employee_id=employee.id, phase="request")
        with pytest.raises(HrError) as exc:
            run_leave_validators(check)
        assert "nope" in str(exc.value)


def test_fan_out_ignores_contributor_from_disabled_module(synced, provision):
    tenant = provision("hrlv12", modules=("hr",))
    extensions.register("hr.leave_validators", _Dummy(["should-not-run"]), "demo")
    with tenant_context(tenant):
        employee = _mk_employee()
        _mk_leave_type()
        check = _check(employee_id=employee.id, phase="request")
        run_leave_validators(check)  # does not raise: demo is not enabled
