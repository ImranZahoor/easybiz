import hashlib
import tempfile

import pytest
from django.core.files.base import ContentFile
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.files import service as files
from easybiz.core.files.models import File
from easybiz.core.files.service import FileError


def _storages(tmp):
    return {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "files": {"BACKEND": "django.core.files.storage.FileSystemStorage", "OPTIONS": {"location": tmp}},
    }


def _store(tenant, data, **over):
    kw = dict(name="d.pdf", mime="application/pdf", owner_module="hr", owner_type="document")
    kw.update(over)
    with tenant_context(tenant):
        return files.store(ContentFile(data), **kw)


def test_store_open_roundtrip(synced, provision):
    tenant = provision(slug="filesv1", modules=())
    with tempfile.TemporaryDirectory() as tmp, override_settings(STORAGES=_storages(tmp)):
        data = b"hello world " * 1000
        f = _store(tenant, data)
        assert f.size == len(data)
        assert f.sha256 == hashlib.sha256(data).hexdigest()
        with tenant_context(tenant):
            _f, chunks = files.open(f.id)
            got = b"".join(chunks)
        assert got == data


def test_key_is_tenant_prefixed(synced, provision):
    tenant = provision(slug="filesv2", modules=())
    with tempfile.TemporaryDirectory() as tmp, override_settings(STORAGES=_storages(tmp)):
        f = _store(tenant, b"x")
    assert f.storage_key.startswith("tenants/t_filesv2/")


def test_oversize_rejected(synced, provision):
    tenant = provision(slug="filesv3", modules=())
    with tempfile.TemporaryDirectory() as tmp, override_settings(
        STORAGES=_storages(tmp), EASYBIZ_FILES_MAX_BYTES=10
    ):
        with pytest.raises(FileError):
            _store(tenant, b"x" * 50)
        with tenant_context(tenant):
            assert File.objects.count() == 0


def test_disallowed_mime_rejected(synced, provision):
    tenant = provision(slug="filesv4", modules=())
    with tempfile.TemporaryDirectory() as tmp, override_settings(
        STORAGES=_storages(tmp), EASYBIZ_FILES_MIME_ALLOW=["image/png"]
    ):
        with pytest.raises(FileError):
            _store(tenant, b"x", mime="application/pdf")


def test_soft_delete_then_open_raises(synced, provision):
    tenant = provision(slug="filesv5", modules=())
    with tempfile.TemporaryDirectory() as tmp, override_settings(STORAGES=_storages(tmp)):
        f = _store(tenant, b"data")
        with tenant_context(tenant):
            files.soft_delete(f.id)
            with pytest.raises(FileError):
                files.open(f.id)
            assert files.get(f.id).status == "deleted"
