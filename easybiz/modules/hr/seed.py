from decimal import Decimal

from easybiz.core.workflow import commands as workflow_commands
from easybiz.core.workflow import service as workflow_service
from easybiz.core.workflow.enums import ApproverType
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.enums import AccrualPeriod, ChecklistTrigger, LeaveStatus
from easybiz.modules.hr.models import (
    Calendar,
    ChecklistTemplate,
    ChecklistTemplateItem,
    DocumentKind,
    LeaveRequest,
    LeaveType,
)

# Starter document categories; HR admins manage the catalog from there. Single source of truth,
# also used by the seed migration.
DEFAULT_DOCUMENT_KINDS = ["Permit", "Licence", "Identity", "Insurance", "Certificate", "Contract"]

_LEAVE_TYPES = [
    dict(code="annual", name="Annual leave", paid=True, requires_approval=True, accrual_rate=Decimal("20"), accrual_period=AccrualPeriod.ANNUAL.value, carryover_cap=Decimal("5"), max_balance=Decimal("30")),
    dict(code="sick", name="Sick leave", paid=True, requires_approval=True, accrual_rate=Decimal("10"), accrual_period=AccrualPeriod.ANNUAL.value, max_balance=Decimal("15")),
    dict(code="casual", name="Casual leave", paid=True, requires_approval=True, accrual_rate=Decimal("10"), accrual_period=AccrualPeriod.ANNUAL.value),
    dict(code="unpaid", name="Unpaid leave", paid=False, requires_approval=True, accrual_period=AccrualPeriod.NONE.value, allow_negative=True),
    dict(code="maternity", name="Maternity leave", paid=True, requires_approval=True, accrual_period=AccrualPeriod.NONE.value),
    dict(code="paternity", name="Paternity leave", paid=True, requires_approval=True, accrual_period=AccrualPeriod.NONE.value),
    dict(code="bereavement", name="Bereavement leave", paid=True, requires_approval=True, accrual_period=AccrualPeriod.NONE.value),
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
    _seed_document_kinds()
    seed_approval_workflow()


_LEAVE_WORKFLOW = {
    "request_type": "hr.leave",
    "name": "Leave approval",
    "steps": [
        {
            "order": 1,
            "name": "Manager",
            "approver_type": ApproverType.EMPLOYEE_MANAGER.value,
            "fallback_role": "hr_manager",
        },
    ],
}


def seed_approval_workflow() -> None:
    workflow_commands.register_default_definitions([_LEAVE_WORKFLOW])


def backfill_in_flight() -> None:
    """Open a workflow request for every pending leave request that lacks one, so items queued
    before the migration aren't stranded (no task to act on). Idempotent: requests that already
    have a workflow request are skipped. Call after `seed_approval_workflow`."""
    done = set(
        ApprovalRequest.objects.filter(entity_type="hr.leave").values_list("entity_id", flat=True)
    )
    pending = LeaveRequest.objects.filter(status=LeaveStatus.PENDING.value).select_related(
        "employee", "leave_type"
    )
    for lr in pending:
        if lr.id in done:
            continue
        workflow_service.submit(
            "hr.leave",
            entity_type="hr.leave",
            entity_id=lr.id,
            submitted_by=lr.employee.user_id,
            context={
                "working_days": float(lr.working_days),
                "start_date": lr.start_date.isoformat(),
                "end_date": lr.end_date.isoformat(),
                "leave_type_code": lr.leave_type.code,
                "employee_name": lr.employee.display_label,
            },
            notify=False,
        )


def _seed_leave_types() -> None:
    if LeaveType.objects.exists():
        return
    for spec in _LEAVE_TYPES:
        LeaveType.objects.create(**spec)


def _seed_document_kinds() -> None:
    if DocumentKind.objects.exists():
        return
    for name in DEFAULT_DOCUMENT_KINDS:
        DocumentKind.objects.create(name=name)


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
