from django.db import IntegrityError, transaction

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.errors import DomainError
from easybiz.core.iam import service as iam
from easybiz.core.kernel import capabilities
from easybiz.core.workflow import service as workflow
from easybiz.modules.attendance import queries
from easybiz.modules.attendance.models import Punch, RegularizationRequest
from easybiz.modules.attendance.resolver import resolve_day

INGEST_PERMISSION = "attendance.punch.ingest"


class AttendanceError(DomainError):
    pass


def request_regularization(*, employee_id, work_date, requested_in, requested_out, reason, actor_id):
    """File a regularization request for an attendance day and open its approval workflow."""
    provider = capabilities.get(EmployeeProvider, optional=True)
    employee = provider.get(employee_id) if provider else None
    if employee is None or employee.user_id is None:
        raise AttendanceError("employee has no linked user to route the request", 422)
    with transaction.atomic():
        request = RegularizationRequest.objects.create(
            employee_id=employee_id, work_date=work_date, requested_in=requested_in,
            requested_out=requested_out, reason=reason, created_by=actor_id,
        )
        approval = workflow.submit(
            "attendance.regularization", entity_type="attendance.regularization", entity_id=request.id,
            submitted_by=employee.user_id,
            context={"work_date": work_date.isoformat(), "employee_id": str(employee_id)},
            notify=False,
        )
        request.workflow_request_id = approval.id
        request.save(update_fields=["workflow_request_id"])
    return request


def ingest_punches(device, items) -> int:
    """Create a Punch per item (resolving badge→employee), skipping any whose source_key already
    exists (idempotent re-sends). Returns the number newly created. Affected (employee, date)
    resolution is triggered by the caller once the resolver exists (plan task 8)."""
    created = 0
    affected: set[tuple] = set()
    for item in items:
        employee_id = queries.resolve_badge(device.id, item.employee_ref)
        try:
            with transaction.atomic():
                Punch.objects.create(
                    device_id=device.id, employee_ref=item.employee_ref, employee_id=employee_id,
                    punched_at=item.punched_at, direction=item.direction, source_key=item.source_key,
                    raw=item.raw or {},
                )
            created += 1
            if employee_id is not None:
                affected.add((employee_id, item.punched_at.date()))
        except IntegrityError:
            continue  # duplicate source_key — already ingested
    for employee_id, work_date in affected:
        resolve_day(employee_id, work_date)
    return created


def issue_device_key(device, *, tenant, actor_id, actor_perms):
    """Mint a per-device API key carrying only the punch-ingest permission; stores it on the device.
    Returns (key, one-time secret) — the secret is shown once and never stored in clear."""
    key, secret = iam.create_api_key(
        tenant, name=f"device:{device.code}", permissions=[INGEST_PERMISSION],
        creator_id=actor_id, creator_perms=actor_perms, scope="write",
    )
    device.api_key_id = key.id
    device.save(update_fields=["api_key_id"])
    return key, secret


def revoke_device_key(device, *, actor_id):
    """Revoke the device's current key (if any) and detach it."""
    if device.api_key_id is not None:
        iam.revoke_api_key(device.api_key_id, actor_id=actor_id)
        device.api_key_id = None
        device.save(update_fields=["api_key_id"])
