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


def test_logout_without_cookie_is_idempotent(synced, provision):
    provision(slug="a9", modules=())
    r = Client().post("/api/auth/logout", HTTP_HOST="a9.localhost")  # no cookie at all
    assert r.status_code in (200, 204)  # idempotent, no error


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


def test_delete_malformed_family_is_404_not_500(synced, provision):
    provision(slug="a7", modules=())
    token = _login("a7").json()["access_token"]
    hdr = {"HTTP_HOST": "a7.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    r = Client().delete("/api/auth/sessions/not-a-uuid", **hdr)
    assert r.status_code == 404  # a non-UUID id is handled, not a 500


def test_cross_origin_refresh_is_refused(synced, provision):
    provision(slug="a8", modules=())
    client = Client()
    client.post(
        "/api/auth/login",
        data={"email": "owner@a8.test", "password": "change-me-now"},
        content_type="application/json",
        HTTP_HOST="a8.localhost",
    )
    # a sibling-subdomain / foreign origin firing the cookie-authed POST is rejected (CSRF guard)
    bad = client.post(
        "/api/auth/refresh", HTTP_HOST="a8.localhost", HTTP_ORIGIN="https://evil.example.com"
    )
    assert bad.status_code == 403
    # the app's own origin is accepted
    ok = client.post(
        "/api/auth/refresh", HTTP_HOST="a8.localhost", HTTP_ORIGIN="http://a8.localhost"
    )
    assert ok.status_code == 200
