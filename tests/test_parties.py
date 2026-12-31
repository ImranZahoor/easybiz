import uuid

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.parties import service as parties

ACTOR = uuid.uuid4()


def test_create_party_dup_and_immutable_code(synced, provision):
    tenant = provision(slug="pty1", modules=())
    with tenant_context(tenant):
        p = parties.create_party("ACME", "Acme Traders", is_customer=True, actor_id=ACTOR)
        assert p.is_customer and not p.is_supplier
        with pytest.raises(DomainError):
            parties.create_party("ACME", "Dup", actor_id=ACTOR)  # 409
        with pytest.raises(DomainError):
            parties.update_party(p.id, {"code": "OTHER"}, actor_id=ACTOR)  # 422 immutable
        parties.update_party(p.id, {"name": "Acme Ltd", "is_supplier": True}, actor_id=ACTOR)
        assert parties.get_party(p.id).name == "Acme Ltd" and parties.get_party(p.id).is_supplier


def test_list_by_role_and_bank_account(synced, provision):
    tenant = provision(slug="pty2", modules=())
    with tenant_context(tenant):
        c = parties.create_party("C1", "Customer", is_customer=True, actor_id=ACTOR)
        parties.create_party("S1", "Supplier", is_supplier=True, actor_id=ACTOR)
        assert [p.code for p in parties.list_parties("customer")] == ["C1"]
        assert [p.code for p in parties.list_parties("supplier")] == ["S1"]
        assert len(parties.list_parties()) == 2
        parties.add_bank_account(c.id, "Main", bank="HBL", iban="PK00HABB0000", actor_id=ACTOR)
        assert parties.get_party(c.id).bank_accounts.count() == 1
