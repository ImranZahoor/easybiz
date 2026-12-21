from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.catalog.models import TenantModule


def test_payroll_module_enables_and_tables_exist(synced, provision):
    tenant = provision(slug="pay1", modules=("hr", "payroll"))
    enabled = set(TenantModule.objects.filter(tenant=tenant, status="enabled").values_list("module_id", flat=True))
    assert {"hr", "payroll"} <= enabled
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import PayComponent, PayGroup

        PayComponent.objects.create(
            code="basic", name="Basic", kind="earning", method="fixed",
            config={"amount": "50000"}, effective_from=date(2026, 1, 1),
        )
        PayGroup.objects.create(code="monthly", name="Monthly", frequency="monthly", proration="fixed_26")
        assert PayComponent.objects.get(code="basic").kind == "earning"
        assert PayGroup.objects.get(code="monthly").hours_per_day == Decimal("8")
