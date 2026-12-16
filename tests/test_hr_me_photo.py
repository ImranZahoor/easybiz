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


def test_me_photo_upload_then_download(synced, provision):
    tenant, owner = _setup(provision, "hrme1")
    user, token = _add_user(tenant, "emp@hrme1.test", ["hr_employee"])
    _post(
        "/api/hr/employees", owner,
        {"employee_no": "E1", "first_name": "A", "last_name": "B", "hire_date": "2024-01-01", "user_id": str(user.id)},
        slug="hrme1",
    )
    png = b"\x89PNG\r\n" + b"img" * 100
    with tempfile.TemporaryDirectory() as tmp, override_settings(STORAGES=_storages(tmp)):
        up = Client().post(
            "/api/hr/me/photo",
            data={"file": SimpleUploadedFile("a.png", png, content_type="image/png")},
            HTTP_HOST="hrme1.localhost",
            HTTP_AUTHORIZATION=f"Bearer {token}",
        )
        assert up.status_code == 200 and up.json()["photo_ref"]
        dl = _get("/api/hr/me/photo", token, slug="hrme1")
        assert dl.status_code == 200
        assert b"".join(dl.streaming_content) == png
        assert dl["X-Content-Type-Options"] == "nosniff"


def test_me_photo_not_an_employee_is_404(synced, provision):
    tenant, _owner = _setup(provision, "hrme2")
    _user, token = _add_user(tenant, "nobody@hrme2.test", ["hr_employee"])
    dl = _get("/api/hr/me/photo", token, slug="hrme2")
    assert dl.status_code == 404
