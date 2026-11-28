import uuid

from django.test import Client


def _login(slug):  # the tenant is provisioned by the caller first
    return Client().post(
        "/api/auth/login",
        data={"email": f"owner@{slug}.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST=f"{slug}.localhost",
    )


def _refresh(client, slug):
    return client.post("/api/auth/refresh", HTTP_HOST=f"{slug}.localhost")


def test_login_sets_httponly_refresh_cookie(synced, provision):
    provision(slug="a1", modules=())
    r = _login("a1")
    assert r.status_code == 200 and r.json()["access_token"]
    c = r.cookies["refresh_token"]
    assert c["httponly"] and c["samesite"] == "Strict" and c["path"] == "/api/auth"


def test_refresh_rotates_and_returns_new_access(synced, provision):
    provision(slug="a2", modules=())
    client = Client()
    client.post(
        "/api/auth/login",
        data={"email": "owner@a2.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST="a2.localhost",
    )
    r = _refresh(client, "a2")
    assert r.status_code == 200 and r.json()["access_token"]
    assert r.cookies["refresh_token"].value  # a new cookie was set


def test_reused_refresh_token_is_401_and_kills_family(synced, provision):
    provision(slug="a3", modules=())
    client = Client()
    client.post(
        "/api/auth/login",
        data={"email": "owner@a3.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST="a3.localhost",
    )
    stale = client.cookies["refresh_token"].value  # capture the first token
    _refresh(client, "a3")  # rotate → `stale` now revoked
    replay = Client()
    replay.cookies["refresh_token"] = stale
    assert replay.post("/api/auth/refresh", HTTP_HOST="a3.localhost").status_code == 401
    # family now dead: the client's current (rotated) cookie also fails
    assert _refresh(client, "a3").status_code == 401


def test_logout_clears_cookie_and_revokes(synced, provision):
    provision(slug="a4", modules=())
    client = Client()
    client.post(
        "/api/auth/login",
        data={"email": "owner@a4.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST="a4.localhost",
    )
    out = client.post("/api/auth/logout", HTTP_HOST="a4.localhost")
    assert out.status_code in (200, 204)
    assert _refresh(client, "a4").status_code == 401  # family revoked


def test_sessions_list_and_delete(synced, provision):
    provision(slug="a5", modules=())
    token = _login("a5").json()["access_token"]
    hdr = {"HTTP_HOST": "a5.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    sessions = Client().get("/api/auth/sessions", **hdr).json()
    assert len(sessions) >= 1 and "family" in sessions[0]
    fam = sessions[0]["family"]
    assert Client().delete(f"/api/auth/sessions/{fam}", **hdr).status_code in (200, 204)
    assert all(s["family"] != fam for s in Client().get("/api/auth/sessions", **hdr).json())


def test_delete_other_users_family_is_404(synced, provision):
    provision(slug="a6", modules=())
    token = _login("a6").json()["access_token"]
    hdr = {"HTTP_HOST": "a6.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    r = Client().delete(f"/api/auth/sessions/{uuid.uuid4()}", **hdr)
    assert r.status_code == 404
