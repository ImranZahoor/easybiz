import uuid

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.items import service as items

ACTOR = uuid.uuid4()


def test_create_item_dup_immutable_code_and_patch(synced, provision):
    tenant = provision(slug="itm1", modules=())
    with tenant_context(tenant):
        i = items.create_item("SKU1", "Shirt", unit="dozen", hs_code="6205", tax_category="standard", actor_id=ACTOR)
        assert i.unit == "dozen" and i.hs_code == "6205"
        with pytest.raises(DomainError):
            items.create_item("SKU1", "Dup", actor_id=ACTOR)  # 409
        with pytest.raises(DomainError):
            items.update_item(i.id, {"code": "SKU2"}, actor_id=ACTOR)  # 422 immutable
        items.update_item(i.id, {"name": "Cotton shirt", "tax_category": "reduced"}, actor_id=ACTOR)
        got = items.get_item(i.id)
        assert got.name == "Cotton shirt" and got.tax_category == "reduced"
        assert [x.code for x in items.list_items()] == ["SKU1"]
