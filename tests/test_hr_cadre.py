import uuid
from datetime import date

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.modules.hr import commands, queries
from easybiz.modules.hr.models import Employee, Position

ACTOR = uuid.uuid4()


def test_create_cadre_and_unique_code(synced, provision):
    tenant = provision(slug="cd1", modules=("hr",))
    with tenant_context(tenant):
        commands.create_cadre("TECH", "Technical IC", actor_id=ACTOR)
        assert [c.code for c in queries.list_cadres()] == ["TECH"]
        with pytest.raises(DomainError):
            commands.create_cadre("TECH", "Dup", actor_id=ACTOR)


def test_update_cadre_fields_and_code(synced, provision):
    tenant = provision(slug="cd2", modules=("hr",))
    with tenant_context(tenant):
        c = commands.create_cadre("MGMT", "Management", actor_id=ACTOR)
        commands.update_cadre(c.id, {"name": "Leadership", "is_active": False}, actor_id=ACTOR)
        c.refresh_from_db()
        assert c.name == "Leadership" and c.is_active is False
        # nothing keys a cadre by value, so its code is editable (unlike Grade)
        commands.update_cadre(c.id, {"code": "LEAD"}, actor_id=ACTOR)
        c.refresh_from_db()
        assert c.code == "LEAD"


def test_update_cadre_rejects_duplicate_code(synced, provision):
    tenant = provision(slug="cd3", modules=("hr",))
    with tenant_context(tenant):
        commands.create_cadre("TECH", "Technical", actor_id=ACTOR)
        other = commands.create_cadre("MGMT", "Management", actor_id=ACTOR)
        with pytest.raises(DomainError):
            commands.update_cadre(other.id, {"code": "TECH"}, actor_id=ACTOR)


def test_position_belongs_to_cadre(synced, provision):
    tenant = provision(slug="cd4", modules=("hr",))
    with tenant_context(tenant):
        c = commands.create_cadre("TECH", "Technical IC", actor_id=ACTOR)
        pos = commands.create_position("Engineer", cadre_id=c.id, actor_id=ACTOR)
        assert queries.get_position(pos.id).cadre_id == c.id
        # repoint to another cadre
        d = commands.create_cadre("MGMT", "Management", actor_id=ACTOR)
        commands.update_position(pos.id, {"cadre_id": str(d.id)}, ACTOR)
        assert queries.get_position(pos.id).cadre_id == d.id


def test_position_rejects_unknown_cadre(synced, provision):
    tenant = provision(slug="cd5", modules=("hr",))
    with tenant_context(tenant):
        with pytest.raises(DomainError):
            commands.create_position("Engineer", cadre_id=uuid.uuid4(), actor_id=ACTOR)
