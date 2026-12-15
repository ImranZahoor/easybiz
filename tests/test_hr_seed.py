from django_tenants.utils import tenant_context

from easybiz.core.kernel import lifecycle
from easybiz.modules.hr.models import Calendar, ChecklistTemplate, LeaveType


def test_enabling_hr_seeds_standard_defaults(synced, provision):
    tenant = provision(slug="hrseed1", modules=("hr",))
    with tenant_context(tenant):
        assert LeaveType.objects.count() == 7
        assert {lt.code for lt in LeaveType.objects.all()} >= {"annual", "sick", "unpaid", "maternity"}

        calendar = Calendar.objects.get(is_default=True)
        assert calendar.weekend_days == [5, 6]

        assert {t.trigger for t in ChecklistTemplate.objects.all()} == {"onboarding", "offboarding"}
        onboarding = ChecklistTemplate.objects.get(trigger="onboarding")
        assert onboarding.items.count() == 6
        first = onboarding.items.order_by("order").first()
        assert first.order == 0
        assert first.assignee_role  # each item carries an assignee role


def test_seed_does_not_duplicate_on_reenable(synced, provision):
    tenant = provision(slug="hrseed2", modules=("hr",))
    with tenant_context(tenant):
        leave_before = LeaveType.objects.count()
        templates_before = ChecklistTemplate.objects.count()
        calendars_before = Calendar.objects.count()

    lifecycle.disable_module(tenant, "hr")
    lifecycle.enable_module(tenant, "hr")

    with tenant_context(tenant):
        assert LeaveType.objects.count() == leave_before
        assert ChecklistTemplate.objects.count() == templates_before
        assert Calendar.objects.count() == calendars_before


def test_reenable_preserves_tenant_edits_and_does_not_reseed(synced, provision):
    tenant = provision(slug="hrseed3", modules=("hr",))
    with tenant_context(tenant):
        LeaveType.objects.filter(code="casual").delete()  # tenant removed a default
        LeaveType.objects.create(code="study", name="Study leave", paid=True, requires_approval=True)

    lifecycle.disable_module(tenant, "hr")
    lifecycle.enable_module(tenant, "hr")

    with tenant_context(tenant):
        codes = {lt.code for lt in LeaveType.objects.all()}
        assert "study" in codes  # tenant's own type kept
        assert "casual" not in codes  # the removed default is NOT re-seeded (collection non-empty)
