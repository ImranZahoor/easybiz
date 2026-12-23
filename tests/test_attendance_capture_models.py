import uuid
from datetime import datetime, timezone

import pytest
from django.db import IntegrityError, transaction
from django_tenants.utils import tenant_context

from easybiz.modules.attendance.enums import PunchDirection
from easybiz.modules.attendance.models import Device, EmployeeBadge, Punch


def test_capture_model_defaults(synced, provision):
    tenant = provision(slug="ac1", modules=("attendance",))
    with tenant_context(tenant):
        d = Device.objects.create(code="dev1", name="Door 1", kind="biometric")
        assert d.active is True and d.api_key_id is None
        p = Punch.objects.create(device_id=d.id, employee_ref="B-1", punched_at=datetime(2026, 11, 2, 9, 0, tzinfo=timezone.utc),
                                 direction=PunchDirection.IN.value, source_key="dev1:B-1:in:1")
        assert p.employee_id is None


def test_punch_source_key_unique(synced, provision):
    tenant = provision(slug="ac2", modules=("attendance",))
    with tenant_context(tenant):
        d = Device.objects.create(code="dev1", name="D", kind="api")
        Punch.objects.create(device_id=d.id, employee_ref="x", punched_at=datetime(2026, 11, 2, 9, 0, tzinfo=timezone.utc),
                             direction=PunchDirection.IN.value, source_key="k1")
        with pytest.raises(IntegrityError):
            with transaction.atomic():
                Punch.objects.create(device_id=d.id, employee_ref="x", punched_at=datetime(2026, 11, 2, 9, 1, tzinfo=timezone.utc),
                                     direction=PunchDirection.IN.value, source_key="k1")


def test_badge_unique_per_device(synced, provision):
    tenant = provision(slug="ac3", modules=("attendance",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        dev = uuid.uuid4()
        EmployeeBadge.objects.create(employee_id=emp, badge="B-1", device_id=dev)
        with pytest.raises(IntegrityError):
            with transaction.atomic():
                EmployeeBadge.objects.create(employee_id=uuid.uuid4(), badge="B-1", device_id=dev)
