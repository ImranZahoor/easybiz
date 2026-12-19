from decimal import Decimal

from easybiz.modules.hr.enums import ChecklistTrigger
from easybiz.modules.hr.models import Calendar, ChecklistTemplate, ChecklistTemplateItem, LeaveType

_LEAVE_TYPES = [
    dict(code="annual", name="Annual leave", paid=True, requires_approval=True, accrual_rate=Decimal("20"), accrual_period="annual", carryover_cap=Decimal("5"), max_balance=Decimal("30")),
    dict(code="sick", name="Sick leave", paid=True, requires_approval=True, accrual_rate=Decimal("10"), accrual_period="annual", max_balance=Decimal("15")),
    dict(code="casual", name="Casual leave", paid=True, requires_approval=True, accrual_rate=Decimal("10"), accrual_period="annual"),
    dict(code="unpaid", name="Unpaid leave", paid=False, requires_approval=True, accrual_period="none", allow_negative=True),
    dict(code="maternity", name="Maternity leave", paid=True, requires_approval=True, accrual_period="none"),
    dict(code="paternity", name="Paternity leave", paid=True, requires_approval=True, accrual_period="none"),
    dict(code="bereavement", name="Bereavement leave", paid=True, requires_approval=True, accrual_period="none"),
]

_ONBOARDING_ITEMS = [
    ("Prepare workstation and equipment", "IT"),
    ("Create email and system accounts", "IT"),
    ("Collect signed documents and IDs", "HR"),
    ("Add to payroll and benefits", "HR"),
    ("Assign a buddy and manager introduction", "Manager"),
    ("First-day orientation and policies", "HR"),
]

_OFFBOARDING_ITEMS = [
    ("Revoke system access and accounts", "IT"),
    ("Collect equipment and assets", "IT"),
    ("Final pay and settle dues", "HR"),
    ("Knowledge handover", "Manager"),
    ("Exit interview", "HR"),
    ("Remove from payroll and benefits", "HR"),
]


def seed_defaults() -> None:
    """Populate standard HR config for a freshly enabled tenant — leave types, a default Mon-Fri
    calendar, and onboarding/offboarding checklist templates. Each collection is seeded only when
    empty, so a disable -> re-enable (data kept) adds nothing and tenant edits are never clobbered.
    Runs inside the enable transaction (see `lifecycle.enable_module`), so it is tenant-scoped.
    """
    _seed_leave_types()
    _seed_calendar()
    _seed_checklists()
    _seed_approval_workflow()


_LEAVE_WORKFLOW = {
    "request_type": "hr.leave",
    "name": "Leave approval",
    "steps": [
        {
            "order": 1,
            "name": "Manager",
            "approver_type": "employee_manager",
            "fallback_role": "hr_manager",
        },
    ],
}


def _seed_approval_workflow() -> None:
    from easybiz.core.workflow import commands as workflow

    workflow.register_default_definitions([_LEAVE_WORKFLOW])


def _seed_leave_types() -> None:
    if LeaveType.objects.exists():
        return
    for spec in _LEAVE_TYPES:
        LeaveType.objects.create(**spec)


def _seed_calendar() -> None:
    if Calendar.objects.exists():
        return
    Calendar.objects.create(code="standard", name="Standard (Mon–Fri)", is_default=True, weekend_days=[5, 6])


def _seed_checklists() -> None:
    if ChecklistTemplate.objects.exists():
        return
    for name, trigger, items in [
        ("Employee onboarding", ChecklistTrigger.ONBOARDING.value, _ONBOARDING_ITEMS),
        ("Employee offboarding", ChecklistTrigger.OFFBOARDING.value, _OFFBOARDING_ITEMS),
    ]:
        template = ChecklistTemplate.objects.create(name=name, trigger=trigger)
        for order, (label, role) in enumerate(items):
            ChecklistTemplateItem.objects.create(template=template, order=order, label=label, assignee_role=role)
