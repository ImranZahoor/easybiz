import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, override_settings

from tests.test_hr_positions_api import _add_user, _get, _post, _setup


def _storages(tmp):
    return {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        "files": {"BACKEND": "django.core.files.storage.FileSystemStorage", "OPTIONS": {"location": tmp}},
    }


def _employee(owner, slug):
    return _post(
        "/api/hr/employees", owner,
        {"employee_no": "E1", "first_name": "A", "last_name": "B", "hire_date": "2024-01-01"},
        slug=slug,
    ).json()["id"]


def _document(owner, slug, eid):
    return _post(
        f"/api/hr/employees/{eid}/documents", owner, {"kind": "visa", "name": "Visa"}, slug=slug
    ).json()["id"]


def _upload(path, token, data, slug, filename="d.pdf", ctype="application/pdf"):
    return Client().post(
        path,
        data={"file": SimpleUploadedFile(filename, data, content_type=ctype)},
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def test_upload_then_download_document(synced, provision):
    _tenant, owner = _setup(provision, "hrdf1")
    eid = _employee(owner, "hrdf1")
    did = _document(owner, "hrdf1", eid)
    payload = b"PDF-BYTES-" * 500
    with tempfile.TemporaryDirectory() as tmp, override_settings(STORAGES=_storages(tmp)):
        up = _upload(f"/api/hr/employees/{eid}/documents/{did}/upload", owner, payload, "hrdf1")
        assert up.status_code == 200 and up.json()["file_ref"]
        dl = _get(f"/api/hr/employees/{eid}/documents/{did}/download", owner, slug="hrdf1")
        assert dl.status_code == 200
        assert b"".join(dl.streaming_content) == payload
        assert dl["Content-Disposition"].startswith("attachment")
        assert dl["X-Content-Type-Options"] == "nosniff"


def test_download_without_file_is_404(synced, provision):
    _tenant, owner = _setup(provision, "hrdf2")
    eid = _employee(owner, "hrdf2")
    did = _document(owner, "hrdf2", eid)
    dl = _get(f"/api/hr/employees/{eid}/documents/{did}/download", owner, slug="hrdf2")
    assert dl.status_code == 404


def test_download_requires_document_read(synced, provision):
    tenant, owner = _setup(provision, "hrdf3")
    eid = _employee(owner, "hrdf3")
    did = _document(owner, "hrdf3", eid)
    _user, token = _add_user(tenant, "noread@hrdf3.test", ["hr_employee"])
    dl = _get(f"/api/hr/employees/{eid}/documents/{did}/download", token, slug="hrdf3")
    assert dl.status_code == 403
