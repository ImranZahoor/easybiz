from datetime import timedelta

from django.utils import timezone
from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.notifications.models import Notification, Schedule
from easybiz.core.notifications.service import process_due_schedules
from easybiz.core.users import service as users
from easybiz.core.users.models import Membership, User


def _past(minutes=1):
    return timezone.now() - timedelta(minutes=minutes)


def _schedule(**kw):
    defaults = dict(
        kind="core.role_changed",
        recipients={"type": "all"},
        context={"role": "X"},
        frequency="daily",
        hour=9,
        is_active=True,
        next_run_at=_past(),
    )
    defaults.update(kw)
    return Schedule.objects.create(**defaults)


def test_due_all_schedule_fires_to_active_members(synced, provision):
    tenant = provision(slug="sw1")
    with tenant_context(tenant):
        a = users.create_user("a@sw1.test", tenant, password="change-me-now")
        b = users.create_user("b@sw1.test", tenant, password="change-me-now")
        sched = _schedule()
        counts = process_due_schedules()
        assert counts["fired"] == 1
        recipients = set(Notification.objects.filter(kind="core.role_changed").values_list("user_id", flat=True))
        assert {a.id, b.id} <= recipients  # all active members (incl. the provisioned owner)
        assert recipients == set(
            Membership.objects.filter(tenant=tenant, is_active=True).values_list("user_id", flat=True)
        )
        sched.refresh_from_db()
        assert sched.last_run_at is not None and sched.next_run_at > timezone.now()


def test_role_schedule_reaches_only_active_role_holders(synced, provision):
    tenant = provision(slug="sw2")
    with tenant_context(tenant):
        role = iam.create_role(tenant, "managers", [], "")
        member = users.create_user("m@sw2.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=member.id, role=role)
        # a role holder with no active membership of this tenant must be excluded
        outsider = User.objects.create_user(email="out@sw2.test", password="change-me-now")
        UserRole.objects.create(user_id=outsider.id, role=role)
        _schedule(recipients={"type": "role", "role": "managers"})
        process_due_schedules()
        recipients = set(Notification.objects.filter(kind="core.role_changed").values_list("user_id", flat=True))
        assert recipients == {member.id}


def test_worker_is_idempotent(synced, provision):
    tenant = provision(slug="sw3")
    with tenant_context(tenant):
        users.create_user("a@sw3.test", tenant, password="change-me-now")
        _schedule()
        process_due_schedules()
        after_first = Notification.objects.filter(kind="core.role_changed").count()
        process_due_schedules()  # second pass sees advanced next_run_at
        assert Notification.objects.filter(kind="core.role_changed").count() == after_first


def test_empty_role_fires_nothing_but_advances(synced, provision):
    tenant = provision(slug="sw4")
    with tenant_context(tenant):
        sched = _schedule(recipients={"type": "role", "role": "ghosts"})
        counts = process_due_schedules()
        assert counts["fired"] == 1
        assert Notification.objects.filter(kind="core.role_changed").count() == 0
        sched.refresh_from_db()
        assert sched.is_active is True and sched.next_run_at > timezone.now()


def test_inactive_schedule_is_skipped(synced, provision):
    tenant = provision(slug="sw5")
    with tenant_context(tenant):
        users.create_user("a@sw5.test", tenant, password="change-me-now")
        _schedule(is_active=False)
        counts = process_due_schedules()
        assert counts["fired"] == 0
        assert Notification.objects.filter(kind="core.role_changed").count() == 0
