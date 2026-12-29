"""Sessão e senha: login genérico, troca de senha derruba outras sessões, perfil, CSRF em HTTPS."""

import pytest

from app import create_app
from config import TestingConfig
from extensions import db
from services import invite_service

PASSWORD = "Senha-Forte-123"
NEW_PASSWORD = "Outra-Senha-456"
LOGIN = "/api/v1/auth/login"
REGISTER = "/api/v1/auth/register"
CSRF = "/api/v1/auth/csrf"
HTTPS = "https://localhost"


def test_login_failure_is_generic(api, make_user, new_client):
    make_user("ana@exemplo.com")

    wrong_password = new_client().post(LOGIN, json={"email": "ana@exemplo.com", "password": "errada-Senha-1"})
    unknown_email = new_client().post(LOGIN, json={"email": "ninguem@exemplo.com", "password": PASSWORD})

    assert wrong_password.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_password.get_json()["error"] == unknown_email.get_json()["error"]
    assert wrong_password.get_json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_login_is_case_insensitive_on_email(new_client, make_user):
    make_user("ana@exemplo.com")

    resp = new_client().post(LOGIN, json={"email": "ANA@Exemplo.com", "password": PASSWORD})

    assert resp.status_code == 200
    assert resp.get_json()["email"] == "ana@exemplo.com"


def test_session_cookie_has_own_name(make_user, new_client):
    make_user("ana@exemplo.com")

    resp = new_client().post(LOGIN, json={"email": "ana@exemplo.com", "password": PASSWORD})

    assert resp.status_code == 200
    assert resp.headers.getlist("Set-Cookie")[0].startswith("caderno_session=")


def test_me_requires_session(api):
    resp = api.get("/api/v1/auth/me")

    assert resp.status_code == 401


def test_patch_me_updates_week_start_and_name(make_user):
    client = make_user("ana@exemplo.com")

    resp = client.patch("/api/v1/auth/me", json={"week_start": 1, "last_name": ""})

    assert resp.status_code == 200
    assert resp.get_json()["week_start"] == 1
    assert resp.get_json()["last_name"] is None


def test_patch_me_rejects_invalid_week_start(make_user):
    client = make_user("ana@exemplo.com")

    resp = client.patch("/api/v1/auth/me", json={"week_start": 7})

    assert resp.status_code == 400
    assert "week_start" in resp.get_json()["error"]["fields"]


def test_change_password_signs_out_other_sessions(make_user, new_client):
    first = make_user("ana@exemplo.com")
    second = new_client()
    assert second.post(LOGIN, json={"email": "ana@exemplo.com", "password": PASSWORD}).status_code == 200

    resp = first.post("/api/v1/auth/change-password", json={"current_password": PASSWORD, "new_password": NEW_PASSWORD})

    assert resp.status_code == 204
    assert first.get("/api/v1/auth/me").status_code == 200  # a sessão atual continua
    assert second.get("/api/v1/auth/me").status_code == 401  # a outra caiu


def test_change_password_requires_current_password(make_user):
    client = make_user("ana@exemplo.com")

    resp = client.post("/api/v1/auth/change-password", json={"current_password": "errada-Senha-1", "new_password": NEW_PASSWORD})

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "WRONG_PASSWORD"


def test_weak_password_is_refused_on_register(api, make_invite):
    code = make_invite()[0]

    resp = api.post(
        "/api/v1/auth/register",
        json={"first_name": "Ana", "email": "ana@exemplo.com", "password": "senhafraca", "invite_code": code},
    )

    assert resp.status_code == 400
    assert "password" in resp.get_json()["error"]["fields"]


def test_logout_ends_session(make_user):
    client = make_user("ana@exemplo.com")

    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401



def _token(client, *, base=None, headers=None) -> str:
    return client.get(CSRF, base_url=base, headers=headers or {}).get_json()["csrf_token"]


def _write(app, url, body, *, base=None, headers=None, token=True):
    """Escrita como o navegador faria: token de uma sessão nova, cabeçalhos extras do teste."""
    client = app.test_client()
    headers = dict(headers or {})
    if token:
        forwarded = {k: v for k, v in headers.items() if k.startswith("X-Forwarded")}
        headers["X-CSRFToken"] = _token(client, base=base, headers=forwarded)
    return client.post(url, json=body, headers=headers, base_url=base)


def _register_body(code, email="ana@exemplo.com"):
    return {"first_name": "Ana", "email": email, "password": PASSWORD, "invite_code": code}


def _login_body(email="ana@exemplo.com"):
    return {"email": email, "password": PASSWORD}


def _assert_csrf_invalid(resp):
    assert resp.status_code == 400, resp.get_json()
    assert resp.get_json()["error"]["code"] == "CSRF_INVALID"


def test_https_register_and_login_with_origin_and_no_referer(app, make_invite, make_user):
    """Site com Referrer-Policy: no-referrer manda só Origin: cadastro e login funcionam."""
    code = make_invite()[0]
    origin = {"Origin": "https://localhost"}

    resp = _write(app, REGISTER, _register_body(code), base=HTTPS, headers=origin)
    assert resp.status_code == 201, resp.get_json()
    resp = _write(app, LOGIN, _login_body(), base=HTTPS, headers=origin)
    assert resp.status_code == 200, resp.get_json()


def test_https_origin_is_normalized(app, make_user):
    make_user("ana@exemplo.com")

    resp = _write(app, LOGIN, _login_body(), base=HTTPS, headers={"Origin": "HTTPS://LOCALHOST:443"})
    assert resp.status_code == 200, resp.get_json()


def test_https_other_origin_with_valid_token_is_refused(app, make_user):
    make_user("ana@exemplo.com")

    resp = _write(app, LOGIN, _login_body(), base=HTTPS, headers={"Origin": "https://evil.exemplo.com"})

    _assert_csrf_invalid(resp)


def test_https_null_or_malformed_origin_is_refused(app, make_user):
    make_user("ana@exemplo.com")

    for origin in ("null", "https://[", "http://localhost", "https://localhost:8443"):
        resp = _write(app, LOGIN, _login_body(), base=HTTPS, headers={"Origin": origin})
        _assert_csrf_invalid(resp)


def test_https_without_origin_or_referer_is_refused(app, make_user):
    make_user("ana@exemplo.com")

    _assert_csrf_invalid(_write(app, LOGIN, _login_body(), base=HTTPS))


def test_https_without_origin_uses_same_origin_referer(app, make_user):
    make_user("ana@exemplo.com")

    resp = _write(app, LOGIN, _login_body(), base=HTTPS, headers={"Referer": "https://localhost/algum/caminho"})
    assert resp.status_code == 200, resp.get_json()

    resp = _write(app, LOGIN, _login_body(), base=HTTPS, headers={"Referer": "https://evil.exemplo.com/"})
    _assert_csrf_invalid(resp)


def test_https_correct_origin_without_token_is_refused(app, make_user):
    make_user("ana@exemplo.com")

    resp = _write(app, LOGIN, _login_body(), base=HTTPS, headers={"Origin": "https://localhost"}, token=False)

    _assert_csrf_invalid(resp)


def test_https_without_or_with_wrong_token_is_refused(app, make_user):
    make_user("ana@exemplo.com")
    origin = {"Origin": "https://localhost"}

    _assert_csrf_invalid(_write(app, LOGIN, _login_body(), base=HTTPS, headers=origin, token=False))

    client = app.test_client()
    _token(client, base=HTTPS)
    resp = client.post(LOGIN, json=_login_body(), headers={**origin, "X-CSRFToken": "token-inventado"}, base_url=HTTPS)
    _assert_csrf_invalid(resp)


@pytest.fixture
def proxy_app(monkeypatch):
    """App atrás de proxy reverso: TRUST_PROXY ligado, como em produção."""
    monkeypatch.setattr(TestingConfig, "TRUST_PROXY", True)
    application = create_app("testing")
    with application.app_context():
        db.create_all()
    yield application
    with application.app_context():
        db.session.remove()
        db.drop_all()


def test_behind_proxy_https_register_and_login_with_origin(proxy_app):
    """HTTP interno + X-Forwarded-Proto/Host (TRUST_PROXY) vale como HTTPS na checagem de origem."""
    with proxy_app.app_context():
        code = invite_service.create_invites(None, 1, 30)[0].code
    forwarded = {"X-Forwarded-Proto": "https", "X-Forwarded-Host": "caderno.exemplo.com"}
    origin = {**forwarded, "Origin": "https://caderno.exemplo.com"}

    resp = _write(proxy_app, REGISTER, _register_body(code), headers=origin)
    assert resp.status_code == 201, resp.get_json()
    resp = _write(proxy_app, LOGIN, _login_body(), headers=origin)
    assert resp.status_code == 200, resp.get_json()

    resp = _write(proxy_app, LOGIN, _login_body(), headers={**forwarded, "Origin": "https://evil.exemplo.com"})
    _assert_csrf_invalid(resp)


def test_plain_http_write_without_origin_still_works(make_user):
    client = make_user("ana@exemplo.com")
    resp = client.post(LOGIN, json=_login_body())
    assert resp.status_code == 200, resp.get_json()
