from easybiz.core.api.refs import label_users, ref
from easybiz.core.api.types import Ref
from easybiz.core.users.models import User
from easybiz.modules.timesheets.models import Project


def test_user_display_label_falls_back_to_email():
    assert User(name="", email="a@x.com").display_label == "a@x.com"


def test_user_display_label_prefers_name():
    assert User(name="Bilal Ahmed", email="a@x.com").display_label == "Bilal Ahmed"


def test_project_display_label():
    assert Project(code="ACME-WEB", name="Acme website").display_label == "ACME-WEB — Acme website"


def test_ref_of_project():
    p = Project(code="ACME-WEB", name="Acme website")
    r = ref(p)
    assert isinstance(r, Ref)
    assert r.id == str(p.id) and r.label == "ACME-WEB — Acme website"


def test_label_users_batches_in_one_query(django_assert_num_queries):
    u1 = User.objects.create_user(email="u1@refs.test", name="User One", password="change-me-now")
    u2 = User.objects.create_user(email="u2@refs.test", password="change-me-now")
    unknown = "00000000-0000-0000-0000-000000000000"
    try:
        with django_assert_num_queries(1):
            labels = label_users([u1.id, u2.id, u1.id, unknown])
        assert labels[str(u1.id)] == "User One"
        assert labels[str(u2.id)] == "u2@refs.test"
        assert unknown not in labels
    finally:
        User.objects.filter(email__in=["u1@refs.test", "u2@refs.test"]).delete()
