from django.core import mail
from django.test import override_settings

from easybiz.core.users.models import User
from tests.test_platform_auth_api import plat_post
from tests.test_platform_tenants_write import _cleanup, _create

LOCMEM = "django.core.mail.backends.locmem.EmailBackend"
PLATFORM_EMAIL = {
    "host": "smtp",
    "port": 25,
    "username": "",
    "password": "",
    "use_tls": False,
    "from_addr": "sys@easybiz",
}


@override_settings(EMAIL_BACKEND=LOCMEM, EASYBIZ_PLATFORM_EMAIL=PLATFORM_EMAIL)
def test_operator_invite_emails_via_platform(admin, request):
    _, token = admin
    request.addfinalizer(lambda: User.objects.filter(email="invitee@platform.test").delete())
    mail.outbox = []
    r = plat_post("/api/platform/admins", token, {"email": "invitee@platform.test"})
    assert r.status_code == 201 and r.json()["invite"]["url"]
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["invitee@platform.test"]


@override_settings(EMAIL_BACKEND=LOCMEM, EASYBIZ_PLATFORM_EMAIL=PLATFORM_EMAIL)
def test_owner_invite_emails_via_platform(admin, request, synced):
    _, token = admin
    _cleanup(request, "ownml", emails=("owner@ownml.test",))
    mail.outbox = []
    r = _create(token, "ownml", owner_password=None)
    assert r.status_code == 201 and r.json()["owner_invite"]["url"]
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["owner@ownml.test"]
