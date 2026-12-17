import uuid

import pytest
from django.db import IntegrityError
from django_tenants.utils import tenant_context


def test_preference_roundtrip_and_unique(synced, db_tenant):
    from easybiz.core.notifications.models import Preference

    with tenant_context(db_tenant):
        uid = uuid.uuid4()
        p = Preference.objects.create(user_id=uid, kind="*", channels=["in_app"])
        p.refresh_from_db()
        assert p.channels == ["in_app"]
        with pytest.raises(IntegrityError):
            Preference.objects.create(user_id=uid, kind="*", channels=["email"])
