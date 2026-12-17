import pytest
from cryptography.fernet import Fernet
from django.test import override_settings

from easybiz.core import crypto
from easybiz.core.crypto import CryptoUnavailable

_KEY = Fernet.generate_key().decode()


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_encrypt_decrypt_roundtrip():
    assert crypto.is_configured() is True
    token = crypto.encrypt("hunter2")
    assert token != "hunter2"
    assert crypto.decrypt(token) == "hunter2"


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_decrypt_garbage_is_none():
    assert crypto.decrypt("not-a-valid-token") is None


@override_settings(EASYBIZ_SECRET_KEY="")
def test_unconfigured_disables_without_failing_open():
    assert crypto.is_configured() is False
    assert crypto.decrypt("anything") is None
    with pytest.raises(CryptoUnavailable):
        crypto.encrypt("secret")
