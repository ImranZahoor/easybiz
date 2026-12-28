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


# --- API ---------------------------------------------------------------------
from tests.test_hr_positions_api import _add_user, _get, _patch, _post, _setup  # noqa: E402


def test_api_crud_and_duplicate(synced, provision):
    _, owner = _setup(provision, "dka")
    created = _post("/api/hr/document-kinds", owner, {"name": "Visa"}, slug="dka")
    assert created.status_code == 201 and created.json()["name"] == "Visa"
    kid = created.json()["id"]
    assert any(k["name"] == "Visa" for k in _get("/api/hr/document-kinds", owner, slug="dka").json())
    dup = _post("/api/hr/document-kinds", owner, {"name": "Visa"}, slug="dka")
    assert dup.status_code == 409
    patched = _patch(f"/api/hr/document-kinds/{kid}", owner, {"is_active": False}, slug="dka")
    assert patched.status_code == 200 and patched.json()["is_active"] is False


def test_api_requires_manage_to_create(synced, provision):
    tenant, _ = _setup(provision, "dkb")
    _, tok = _add_user(tenant, "u@dkb.test", ["hr_manager"])  # read-only on config
    r = _post("/api/hr/document-kinds", tok, {"name": "Visa"}, slug="dkb")
    assert r.status_code == 403
    assert _get("/api/hr/document-kinds", tok, slug="dkb").status_code == 200  # hr.config.read
