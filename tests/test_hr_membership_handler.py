import datetime

from django_tenants.utils import tenant_context

from easybiz.core.events import service as events
from easybiz.core.events.models import OutboxEvent
from easybiz.core.kernel import lifecycle

USER = "44444444-4444-4444-4444-444444444444"


def _seed_employee(tenant):
    from easybiz.modules.hr.models import Employee

    with tenant_context(tenant):
        return Employee.objects.create(
            employee_no="E-900",
            first_name="Ada",
            last_name="Lovelace",
            hire_date=datetime.date(2026, 1, 15),
            user_id=USER,
        )


def test_membership_removed_clears_user_id_idempotently(synced, db_tenant):
    lifecycle.enable_module(db_tenant, "hr")
    from easybiz.modules.hr.models import Employee

    employee = _seed_employee(db_tenant)
    with tenant_context(db_tenant):
        ev = OutboxEvent.objects.create(
            name="core.membership.removed", producer="core", payload={"user_id": USER}
        )
        events.dispatch_pending()
        refreshed = Employee.objects.get(id=employee.id)
        assert refreshed.user_id is None  # link cleared
        assert Employee.objects.filter(id=employee.id).exists()  # row kept

        # idempotency: redelivering the same event must not error or disturb the cleared state
        ev.status = OutboxEvent.PENDING
        ev.next_attempt_at = ev.created_at
        ev.save(update_fields=["status", "next_attempt_at"])
        events.dispatch_pending()
        assert Employee.objects.get(id=employee.id).user_id is None
