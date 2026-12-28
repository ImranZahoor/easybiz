import uuid

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.modules.hr import commands, queries
from easybiz.modules.hr.models import DocumentKind
from easybiz.modules.hr.seed import DEFAULT_DOCUMENT_KINDS

ACTOR = uuid.uuid4()


def test_defaults_seeded_on_enable(synced, provision):
    tenant = provision(slug="dk0", modules=("hr",))
    with tenant_context(tenant):
        names = {k.name for k in queries.list_document_kinds()}
        assert set(DEFAULT_DOCUMENT_KINDS) <= names


def test_create_and_unique_name(synced, provision):
    tenant = provision(slug="dk1", modules=("hr",))
    with tenant_context(tenant):
        before = len(queries.list_document_kinds())
        commands.create_document_kind("Visa", actor_id=ACTOR)
        assert len(queries.list_document_kinds()) == before + 1
        with pytest.raises(DomainError):
            commands.create_document_kind("Visa", actor_id=ACTOR)


def test_update_rename_and_reject_duplicate(synced, provision):
    tenant = provision(slug="dk2", modules=("hr",))
    with tenant_context(tenant):
        a = commands.create_document_kind("Visa", actor_id=ACTOR)
        commands.create_document_kind("Passport", actor_id=ACTOR)
        commands.update_document_kind(a.id, {"name": "Work Visa", "is_active": False}, actor_id=ACTOR)
        a.refresh_from_db()
        assert a.name == "Work Visa" and a.is_active is False
        with pytest.raises(DomainError):
            commands.update_document_kind(a.id, {"name": "Passport"}, actor_id=ACTOR)


def test_seed_is_idempotent(synced, provision):
    tenant = provision(slug="dk3", modules=("hr",))
    with tenant_context(tenant):
        from easybiz.modules.hr import seed
        before = DocumentKind.objects.count()
        seed._seed_document_kinds()
        assert DocumentKind.objects.count() == before
