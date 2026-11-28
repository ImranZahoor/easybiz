# F13a — Rotating Refresh Tokens (httpOnly cookie) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the tenant API revocable, rotating sessions — a short-lived access token plus a refresh token carried in an httpOnly cookie — so the upcoming frontend can keep the access token in memory and silently refresh, and a user (or an admin) can see and kill sessions.

**Architecture:** A public `users_refreshtoken` table records each refresh token (as a SHA-256 hash) grouped into a `family`. `login` issues a family and sets the refresh cookie; `refresh` rotates (new token, old one revoked) and re-sets the cookie; presenting an already-revoked token revokes the whole family (theft detection). A small `easybiz/core/users/refresh.py` service owns the hashing/rotation/revocation; thin `/api/auth` endpoints wrap it and manage the cookie. Access-token TTL drops to 15 minutes.

**Tech Stack:** Python 3.13, Django 6.1, django-ninja, PyJWT (HS256, unchanged here), django-tenants, PostgreSQL 16, `uv`/pytest on real PostgreSQL. No new dependencies (`secrets`/`hashlib` stdlib).

**Spec:** `ERP-CORE-SPEC.md` §F13.1 (short-lived access + rotating refresh; the `users_refreshtoken` columns verbatim; family theft-detection; endpoints `refresh`/`logout`/`logout-all`/`sessions`/`DELETE sessions/{family}`), §F18 shell behaviour (httpOnly `SameSite=Strict` cookie scoped to `/api/auth`; access token in memory), and the §6.5/line-1069 note (CORS credentials only for explicit origins). Access TTL 15 min per §F13.1 and the env table (planned 900).

## Global Constraints

- Identity tables stay in `public` (D3): `RefreshToken` lives in the `users` app (a `SHARED_APPS` app), FK to `User` and `tenancy.Tenant`.
- No new dependencies. Imports at top; no module-level docstrings; single-line function docstrings (house style).
- Token secret = 256 bits of `secrets.token_urlsafe(32)`; store only `sha256(raw).hexdigest()` (the raw value lives solely in the cookie). Constant-time compare not needed (lookup is by unique hash).
- Cookie: `httponly=True`, `samesite="Strict"`, `secure=not settings.DEBUG`, `path="/api/auth"`, `max_age=EASYBIZ_REFRESH_TTL_SECONDS`.
- Access TTL = 900s (set `EASYBIZ_JWT_TTL_SECONDS` default to `"900"`); refresh TTL = `EASYBIZ_REFRESH_TTL_SECONDS` default `"1209600"` (14 days).
- CORS credentials: set `CORS_ALLOW_CREDENTIALS = True`. In production only explicit `CORS_ALLOWED_ORIGINS` match (so credentials pair only with named origins); the localhost-wildcard regex stays `DEBUG`-only. Never `*` with credentials.
- Tests on real PostgreSQL (`uv run pytest`); the new migration must be committed (CI `makemigrations --check`).

## Non-goals (deferred)

MFA, SSO, RS256/EdDSA signing keys + JWKS + `jti`/`sid`/`amr` claims, password reset, brute-force throttling, and the `last_used_at` nicety. A legitimate *concurrent* double-refresh (two tabs racing) is treated as reuse → family revoked, per the spec's literal rule; a grace window is a later refinement.

## Review Focus

- **Token reuse / theft** — replaying an already-revoked (rotated-away) refresh token returns 401 **and** revokes the whole family, so the current token in that family stops working too. (Task 1 service + Task 2 integration.)
- **Cross-tenant cookie** — a refresh token minted on tenant A's host, presented to tenant B's host, is rejected (401) and issues nothing. (Task 1: `rotate` checks the row's tenant; Task 2 integration.)
- **Expired refresh** — a token past `expires_at` returns 401, not a fresh access token. (Task 1.)
- **Cookie hardening** — the refresh cookie is `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Secure` when not `DEBUG`; `logout` clears it. (Task 2.)
- **Ownership on session kill** — `DELETE /api/auth/sessions/{family}` only revokes a family belonging to the caller; another user's family is a 404, not a cross-user revoke. (Task 2.)

---

### Task 1: `RefreshToken` model + the rotation/revocation service

**Files:**
- Create: `easybiz/core/users/refresh.py`
- Modify: `easybiz/core/users/models.py` (add `RefreshToken`)
- Create (generated): `easybiz/core/users/migrations/0002_refreshtoken.py`
- Test: `tests/test_refresh_service.py`

**Interfaces:**
- Produces:
  - `models.RefreshToken` — `id` (UUID pk), `user` (FK User, CASCADE), `tenant` (FK `tenancy.Tenant`, CASCADE), `family` (`UUIDField(db_index=True)`), `token_hash` (`CharField(max_length=64, unique=True)`), `created_at` (`auto_now_add`), `expires_at` (`DateTimeField`), `revoked_at` (`DateTimeField(null=True, blank=True)`), `replaced_by` (`UUIDField(null=True, blank=True)`), `user_agent` (`CharField(max_length=400, blank=True, default="")`), `ip` (`GenericIPAddressField(null=True, blank=True)`).
  - `refresh.RefreshError(DomainError)` — raised with status 401, code `"auth.token_invalid"`.
  - `refresh.issue(user, tenant, *, user_agent="", ip=None, family=None) -> tuple[str, RefreshToken]` — mint a raw secret + row; a new `family` (uuid4) when none given. Returns `(raw, row)`.
  - `refresh.rotate(raw, tenant, *, user_agent="", ip=None) -> tuple[str, RefreshToken]` — look up by `sha256(raw)` under `select_for_update` in a transaction; raise `RefreshError` if not found, tenant mismatch, or expired; if the row is already revoked → revoke the whole family then raise `RefreshError` (theft); else mint a new token in the same family, set the old row's `revoked_at=now` and `replaced_by=new.id`, return `(new_raw, new_row)`.
  - `refresh.revoke_family(family) -> None`; `refresh.revoke_all(user) -> None`; `refresh.revoke_family_for_user(user, family) -> bool` (False if no active row in that family for the user).
  - `refresh.active_sessions(user) -> list[RefreshToken]` — the latest non-revoked, non-expired row per family for the user, newest first.
  - `refresh.family_of(raw) -> uuid | None` — the family for a raw token (for marking "current" in the session list / logout), or None.
  - helpers: `_hash(raw) -> str`, `RAW_BYTES = 32`; clock via `django.utils.timezone.now()`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_refresh_service.py
from datetime import timedelta

from django.utils import timezone

from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import refresh
from easybiz.core.users.models import RefreshToken
from easybiz.core.users.service import create_user


def _user_and_tenant(provision, slug):
    provision(slug=slug, modules=())
    t = Tenant.objects.get(slug=slug)
    u = create_user(f"u@{slug}.test", t, password="change-me-now")
    return u, t


def test_issue_then_rotate_revokes_old(synced, provision):
    u, t = _user_and_tenant(provision, "rt1")
    raw, row = refresh.issue(u, t)
    new_raw, new_row = refresh.rotate(raw, t)
    assert new_raw != raw and new_row.family == row.family
    row.refresh_from_db()
    assert row.revoked_at is not None and str(row.replaced_by) == str(new_row.id)


def test_replaying_revoked_token_revokes_family(synced, provision):
    u, t = _user_and_tenant(provision, "rt2")
    raw, row = refresh.issue(u, t)
    new_raw, _ = refresh.rotate(raw, t)          # old `raw` now revoked
    try:
        refresh.rotate(raw, t)                    # reuse the revoked token → theft
        assert False, "expected RefreshError"
    except refresh.RefreshError:
        pass
    # the whole family is now revoked — even the current (new) token no longer works
    try:
        refresh.rotate(new_raw, t)
        assert False, "expected RefreshError"
    except refresh.RefreshError:
        pass
    assert RefreshToken.objects.filter(family=row.family, revoked_at__isnull=True).count() == 0


def test_cross_tenant_token_rejected(synced, provision):
    u, t1 = _user_and_tenant(provision, "rt3")
    provision(slug="rt3b", modules=())
    t2 = Tenant.objects.get(slug="rt3b")
    raw, _ = refresh.issue(u, t1)
    try:
        refresh.rotate(raw, t2)                   # A's token presented to B
        assert False, "expected RefreshError"
    except refresh.RefreshError:
        pass


def test_expired_token_rejected(synced, provision):
    u, t = _user_and_tenant(provision, "rt4")
    raw, row = refresh.issue(u, t)
    RefreshToken.objects.filter(id=row.id).update(expires_at=timezone.now() - timedelta(minutes=1))
    try:
        refresh.rotate(raw, t)
        assert False, "expected RefreshError"
    except refresh.RefreshError:
        pass


def test_active_sessions_and_revoke(synced, provision):
    u, t = _user_and_tenant(provision, "rt5")
    refresh.issue(u, t)
    _, row2 = refresh.issue(u, t)                  # a second family
    assert len(refresh.active_sessions(u)) == 2
    assert refresh.revoke_family_for_user(u, row2.family) is True
    assert len(refresh.active_sessions(u)) == 1
```

- [ ] **Step 2: Add the model + generate the migration** — add `RefreshToken` to `models.py`; run `uv run python manage.py makemigrations users` → `0002_refreshtoken.py`.

- [ ] **Step 3: Run the tests, verify they fail** — Run: `uv run pytest tests/test_refresh_service.py -q` — Expected: FAIL (`refresh` module undefined).

- [ ] **Step 4: Implement `refresh.py`** per Interfaces. `rotate` runs its lookup/decision inside `transaction.atomic()` with `select_for_update()` on the matched row so a concurrent second refresh of the same token serializes (and the loser sees the now-revoked row → family revoked). `active_sessions` groups by `family` (e.g. the newest non-revoked, non-expired row per family).

- [ ] **Step 5: Run the tests, verify they pass** — Run: `uv run pytest tests/test_refresh_service.py -q` — Expected: PASS.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "Add RefreshToken model and rotation/theft-detection service"`

---

### Task 2: `/api/auth` endpoints + cookie + settings/CORS

**Files:**
- Modify: `easybiz/core/api/auth.py` (login sets the cookie; add `refresh`/`logout`/`logout-all`/`sessions`/`DELETE sessions/{family}`)
- Modify: `easybiz/core/api/types.py` (add `SessionOut`)
- Modify: `config/settings.py` (`EASYBIZ_JWT_TTL_SECONDS` default → `"900"`; add `EASYBIZ_REFRESH_TTL_SECONDS`; `CORS_ALLOW_CREDENTIALS = True`)
- Test: `tests/test_refresh_api.py`

**Interfaces:**
- Consumes: `refresh.issue/rotate/revoke_family/revoke_all/revoke_family_for_user/active_sessions/family_of/RefreshError` (Task 1); `encode_tenant_token` + `authenticated` (`security.py`); `django.http.HttpResponse`; ninja injects an `HttpResponse` when a handler declares a `response: HttpResponse` param.
- Produces:
  - `types.SessionOut(Schema)` — `family: str`, `user_agent: str`, `ip: str | None`, `created_at: str`, `current: bool`.
  - Module constants in `auth.py`: `COOKIE_NAME = "refresh_token"`, `COOKIE_PATH = "/api/auth"`; helpers `_set_refresh_cookie(response, raw)` and `_clear_refresh_cookie(response)` using the Global-Constraints attributes.
  - Endpoints (all under `/api/auth`, already mounted): `POST /login` (unchanged body; now also sets the cookie), `POST /refresh` (`auth=None`), `POST /logout` (`auth=None`), `POST /logout-all` (`auth=authenticated`), `GET /sessions` (`auth=authenticated`, `response=list[SessionOut]`), `DELETE /sessions/{family}` (`auth=authenticated`).
  - `_client_meta(request) -> tuple[str, str | None]` → `(user_agent[:400], ip)` from `request.META` (`HTTP_USER_AGENT`, `REMOTE_ADDR`).

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_refresh_api.py
from django.test import Client


def _login(slug):  # the tenant is provisioned by the caller first
    return Client().post(
        "/api/auth/login",
        data={"email": f"owner@{slug}.test", "password": "change-me-now"},
        content_type="application/json", HTTP_HOST=f"{slug}.localhost",
    )


def test_login_sets_httponly_refresh_cookie(synced, provision):
    provision(slug="a1", modules=())
    r = _login("a1")
    assert r.status_code == 200 and r.json()["access_token"]
    c = r.cookies["refresh_token"]
    assert c["httponly"] and c["samesite"] == "Strict" and c["path"] == "/api/auth"


def _refresh(client, slug):
    return client.post("/api/auth/refresh", HTTP_HOST=f"{slug}.localhost")


def test_refresh_rotates_and_returns_new_access(synced, provision):
    provision(slug="a2", modules=())
    client = Client()
    client.post("/api/auth/login", data={"email": "owner@a2.test", "password": "change-me-now"},
                content_type="application/json", HTTP_HOST="a2.localhost")
    r = _refresh(client, "a2")
    assert r.status_code == 200 and r.json()["access_token"]
    assert r.cookies["refresh_token"].value  # a new cookie was set


def test_reused_refresh_token_is_401_and_kills_family(synced, provision):
    provision(slug="a3", modules=())
    client = Client()
    client.post("/api/auth/login", data={"email": "owner@a3.test", "password": "change-me-now"},
                content_type="application/json", HTTP_HOST="a3.localhost")
    stale = client.cookies["refresh_token"].value   # capture the first token
    _refresh(client, "a3")                            # rotate → `stale` now revoked
    replay = Client()
    replay.cookies["refresh_token"] = stale
    assert replay.post("/api/auth/refresh", HTTP_HOST="a3.localhost").status_code == 401
    # family now dead: the client's current (rotated) cookie also fails
    assert _refresh(client, "a3").status_code == 401


def test_logout_clears_cookie_and_revokes(synced, provision):
    provision(slug="a4", modules=())
    client = Client()
    client.post("/api/auth/login", data={"email": "owner@a4.test", "password": "change-me-now"},
                content_type="application/json", HTTP_HOST="a4.localhost")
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
    # a family that isn't the caller's cannot be revoked
    provision(slug="a6", modules=())
    token = _login("a6").json()["access_token"]
    hdr = {"HTTP_HOST": "a6.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    import uuid
    r = Client().delete(f"/api/auth/sessions/{uuid.uuid4()}", **hdr)
    assert r.status_code == 404
```

- [ ] **Step 2: Run them, verify they fail** — Run: `uv run pytest tests/test_refresh_api.py -q` — Expected: FAIL (no cookie; endpoints 404/405).

- [ ] **Step 3: Implement** the endpoints + cookie helpers in `auth.py`, `SessionOut` in `types.py`, and the settings/CORS changes. `refresh`/`logout` read `request.COOKIES.get(COOKIE_NAME)`; a missing cookie on `refresh` → 401 (`RefreshError`), on `logout` → still clear + 204 (idempotent). `sessions` marks `current` by comparing each row's family to `refresh.family_of(cookie)` when a cookie is present. `DELETE sessions/{family}` → `revoke_family_for_user`; `False` → `raise HttpError(404, ...)` (enveloped by F21b). `login`/`refresh`/`logout`/`logout-all` declare `response: HttpResponse` to set/clear the cookie.

- [ ] **Step 4: Run them, verify they pass** — Run: `uv run pytest tests/test_refresh_api.py -q` — Expected: PASS.

- [ ] **Step 5: Full suite + lint + types + migration check** — Run: `uv run pytest -q && uv run ruff check easybiz/core/users/refresh.py easybiz/core/api/auth.py tests/test_refresh_service.py tests/test_refresh_api.py && uv run mypy easybiz/core/users/refresh.py && uv run python manage.py makemigrations --check` — Expected: all green. (If an existing test pinned `expires_in == 3600`, update it to `900`.)

- [ ] **Step 6: Commit** — `git add -A && git commit -m "Add refresh/logout/sessions endpoints with the httpOnly refresh cookie"`

---

## Post-implementation

- Update `README.md` Status with a short F13a paragraph: rotating refresh tokens with family theft-detection; httpOnly `SameSite=Strict` cookie scoped to `/api/auth`; access TTL now 15 min; `sessions`/`logout`/`logout-all`; MFA/SSO/signing-keys/reset deferred.
- One migration (`users.0002_refreshtoken`). No new events.
- **Reviews:** a standard whole-branch review **and** a security review (per the standing instruction — this is core authentication). The security review must confirm: theft detection actually revokes the family on reuse; a stolen/leaked cookie is bounded by rotation + `SameSite=Strict` + `HttpOnly` + `Secure`(prod) + `Path`; cross-tenant and cross-user isolation (a token/family of one tenant or user can't be rotated/revoked by another); `CORS_ALLOW_CREDENTIALS=True` never pairs with `*` or an untrusted origin; and the raw token is never logged or returned in a body (cookie only, hash at rest).
