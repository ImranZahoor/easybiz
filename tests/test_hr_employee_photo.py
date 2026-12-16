import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, override_settings

from tests.test_hr_positions_api import _get, _post, _setup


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


def _upload(path, token, data, slug, filename="a.png", ctype="image/png"):
    return Client().post(
        path,
        data={"file": SimpleUploadedFile(filename, data, content_type=ctype)},
        HTTP_HOST=f"{slug}.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )


def test_upload_then_download_photo(synced, provision):
    _tenant, owner = _setup(provision, "hrph1")
    eid = _employee(owner, "hrph1")
    png = b"\x89PNG\r\n" + b"img-bytes" * 100
    with tempfile.TemporaryDirectory() as tmp, override_settings(STORAGES=_storages(tmp)):
        up = _upload(f"/api/hr/employees/{eid}/photo", owner, png, "hrph1")
        assert up.status_code == 200 and up.json()["photo_ref"]
        dl = _get(f"/api/hr/employees/{eid}/photo", owner, slug="hrph1")
        assert dl.status_code == 200
        assert b"".join(dl.streaming_content) == png
        assert dl["Content-Disposition"] == "inline"
        assert dl["X-Content-Type-Options"] == "nosniff"
        assert dl["Content-Type"] == "image/png"


def test_non_image_rejected(synced, provision):
    _tenant, owner = _setup(provision, "hrph2")
    eid = _employee(owner, "hrph2")
    with tempfile.TemporaryDirectory() as tmp, override_settings(STORAGES=_storages(tmp)):
        up = _upload(f"/api/hr/employees/{eid}/photo", owner, b"%PDF", "hrph2", filename="x.pdf", ctype="application/pdf")
        assert up.status_code == 415


def test_download_without_photo_is_404(synced, provision):
    _tenant, owner = _setup(provision, "hrph3")
    eid = _employee(owner, "hrph3")
    dl = _get(f"/api/hr/employees/{eid}/photo", owner, slug="hrph3")
    assert dl.status_code == 404
