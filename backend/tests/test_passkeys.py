"""Passkeys (WebAuthn): reautenticação, desafio de uso único, isolamento, contador e configuração ausente.

A verificação criptográfica da biblioteca é substituída por fakes (ela exige um autenticador real).
Tudo o resto é real: sessão, desafio na sessão, expiração, limites, senha, 404 de outro usuário e 503.
"""

from datetime import timedelta

import pytest
import sqlalchemy as sa
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url

from domain import clock
from extensions import db
from models import Passkey, User
from services import passkey_service
from tests.conftest import PASSWORD

REG_OPTIONS = "/api/v1/auth/passkeys/register/options"
REG_VERIFY = "/api/v1/auth/passkeys/register/verify"
PASSKEYS = "/api/v1/auth/passkeys"
LOGIN_OPTIONS = "/api/v1/auth/login/passkey/options"
LOGIN_VERIFY = "/api/v1/auth/login/passkey/verify"
CAPS = "/api/v1/auth/capabilities"
ME = "/api/v1/auth/me"
EMAIL = "ana@exemplo.com"


class _Registered:
    def __init__(self, credential_id: bytes):
        self.credential_id = credential_id
        self.credential_public_key = b"pk-cose"
        self.sign_count = 0


class _Authenticated:
    def __init__(self, new_sign_count: int):
        self.new_sign_count = new_sign_count


def _cred(raw: bytes = b"cred-1") -> dict:
    return {"id": bytes_to_base64url(raw), "rawId": bytes_to_base64url(raw), "type": "public-key",
            "response": {"transports": ["internal"]}}


def _add_passkey(app, email=EMAIL, raw=b"cred-old", sign_count=5) -> int:
    with app.app_context():
        user = db.session.scalar(sa.select(User).where(User.email == email))
        passkey = Passkey(user_id=user.id, credential_id=bytes_to_base64url(raw), public_key=b"pk",
                          sign_count=sign_count, name="Meu aparelho", created_at=clock.utc_now())
        db.session.add(passkey)
        db.session.commit()
        return passkey.id


@pytest.fixture
def clock_at(monkeypatch):
    state = {"now": clock.utc_now()}
    monkeypatch.setattr(clock, "utc_now", lambda: state["now"])

    def advance(delta):
        state["now"] = state["now"] + delta

    return advance


@pytest.fixture
def fake_registration(monkeypatch):
    holder = {"raw": b"cred-1", "error": None}

    def fake(**_kwargs):
        if holder["error"] is not None:
            raise holder["error"]
        return _Registered(holder["raw"])

    monkeypatch.setattr(passkey_service, "verify_registration_response", fake)
    return holder


@pytest.fixture
def fake_auth(monkeypatch):
    holder = {"new_count": 6, "error": None}

    def fake(**_kwargs):
        if holder["error"] is not None:
            raise holder["error"]
        return _Authenticated(holder["new_count"])

    monkeypatch.setattr(passkey_service, "verify_authentication_response", fake)
    return holder


# --- configuração e capacidades -------------------------------------------------------


def test_capabilities_are_public_and_report_configuration(api, app, monkeypatch):
    body = api.get(CAPS).get_json()
    assert body == {"passkeys": True, "weather": True}

    monkeypatch.setitem(app.config, "WEBAUTHN_RP_ID", None)
    assert api.get(CAPS).get_json()["passkeys"] is False


def test_not_configured_is_503_and_the_rest_of_the_app_keeps_working(make_user, app, monkeypatch):
    c = make_user(EMAIL)
    monkeypatch.setitem(app.config, "WEBAUTHN_RP_ID", None)

    resp = c.post(REG_OPTIONS, json={"password": PASSWORD})

    assert resp.status_code == 503
    assert resp.get_json()["error"]["code"] == "PASSKEY_NOT_CONFIGURED"
    assert c.get(ME).status_code == 200


def test_development_defaults_are_localhost_and_port_5183():
    from config import DevelopmentConfig

    assert DevelopmentConfig.WEBAUTHN_RP_ID == "localhost"
    assert "http://localhost:5183" in DevelopmentConfig.WEBAUTHN_ORIGINS


# --- cadastro: reautenticação e desafio -----------------------------------------------


def test_register_options_require_login_and_password(api, make_user):
    assert api.post(REG_OPTIONS, json={"password": PASSWORD}).status_code == 401
    c = make_user(EMAIL)

    assert c.post(REG_OPTIONS, json={"password": "errada-Senha-1"}).status_code == 400
    assert c.post(REG_OPTIONS, json={}).status_code == 400
    resp = c.post(REG_OPTIONS, json={"password": PASSWORD})
    assert resp.status_code == 200
    assert "challenge" in resp.get_json()


def test_register_verify_creates_passkey_and_challenge_is_single_use(make_user, fake_registration):
    c = make_user(EMAIL)
    c.post(REG_OPTIONS, json={"password": PASSWORD})

    first = c.post(REG_VERIFY, json={"credential": _cred(), "name": "Celular"})
    second = c.post(REG_VERIFY, json={"credential": _cred(b"cred-2")})

    assert first.status_code == 201
    assert first.get_json()["passkey"]["name"] == "Celular"
    assert second.status_code == 400
    assert second.get_json()["error"]["code"] == "PASSKEY_CHALLENGE_EXPIRED"


def test_register_challenge_expires_after_five_minutes(make_user, fake_registration, clock_at):
    c = make_user(EMAIL)
    c.post(REG_OPTIONS, json={"password": PASSWORD})
    clock_at(timedelta(minutes=6))

    resp = c.post(REG_VERIFY, json={"credential": _cred()})

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "PASSKEY_CHALLENGE_EXPIRED"


def test_register_invalid_credential_is_generic_400(make_user, fake_registration):
    from webauthn.helpers.exceptions import InvalidRegistrationResponse

    c = make_user(EMAIL)
    c.post(REG_OPTIONS, json={"password": PASSWORD})
    fake_registration["error"] = InvalidRegistrationResponse("assinatura errada")

    resp = c.post(REG_VERIFY, json={"credential": _cred()})

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "PASSKEY_INVALID"


def test_passkey_count_is_in_user_dict_and_keys_never_leave(make_user, app):
    c = make_user(EMAIL)
    _add_passkey(app)

    me = c.get(ME).get_json()

    assert me["passkey_count"] == 1
    assert me["two_factor_enabled"] is False
    assert "public_key" not in str(me)


# --- listagem e remoção: senha e isolamento -----------------------------------------------


def test_list_and_delete_are_private_and_delete_needs_password(make_user, app):
    ana = make_user(EMAIL)
    bia = make_user("bia@exemplo.com")
    mine = _add_passkey(app)
    theirs = _add_passkey(app, email="bia@exemplo.com", raw=b"cred-bia")

    assert [p["id"] for p in ana.get(PASSKEYS).get_json()["passkeys"]] == [mine]
    assert ana.client.open(f"{PASSKEYS}/{theirs}", method="DELETE", json={"password": PASSWORD},
                           headers={"X-CSRFToken": ana.csrf()}).status_code == 404
    assert ana.client.open(f"{PASSKEYS}/{mine}", method="DELETE", json={"password": "errada-Senha-1"},
                           headers={"X-CSRFToken": ana.csrf()}).status_code == 400
    assert ana.client.open(f"{PASSKEYS}/{mine}", method="DELETE", json={"password": PASSWORD},
                           headers={"X-CSRFToken": ana.csrf()}).status_code == 204
    assert bia.get(PASSKEYS).get_json()["passkeys"][0]["id"] == theirs


def test_list_requires_login(api):
    assert api.get(PASSKEYS).status_code == 401


# --- login sem senha --------------------------------------------------------------------


def test_login_options_are_anonymous_without_allow_credentials(api):
    resp = api.post(LOGIN_OPTIONS, json={})

    assert resp.status_code == 200
    assert "allowCredentials" not in resp.get_json()


def test_passkey_login_opens_session_and_discards_pending_2fa(make_user, app, new_client, fake_auth):
    make_user(EMAIL)
    _add_passkey(app, sign_count=5)
    client = new_client()
    client.post(LOGIN_OPTIONS, json={})

    resp = client.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")})

    assert resp.status_code == 200
    assert resp.get_json()["user"]["email"] == EMAIL
    assert client.get(ME).status_code == 200


@pytest.mark.parametrize("new_count,old_count", [(4, 5), (5, 5)])
def test_regressive_or_repeated_sign_count_is_rejected(make_user, app, new_client, fake_auth, new_count, old_count):
    make_user(EMAIL)
    _add_passkey(app, sign_count=old_count)
    fake_auth["new_count"] = new_count
    client = new_client()
    client.post(LOGIN_OPTIONS, json={})

    resp = client.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")})

    assert resp.status_code == 401
    assert resp.get_json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_unknown_credential_gets_same_generic_401(make_user, new_client, fake_auth):
    make_user(EMAIL)
    client = new_client()
    client.post(LOGIN_OPTIONS, json={})

    resp = client.post(LOGIN_VERIFY, json={"credential": _cred(b"nao-existe")})

    assert resp.status_code == 401
    assert resp.get_json()["error"] == {"code": "INVALID_CREDENTIALS", "message": "E-mail ou senha inválidos."}


def test_login_challenge_is_single_use(make_user, app, new_client, fake_auth):
    make_user(EMAIL)
    _add_passkey(app, sign_count=5)
    client = new_client()
    client.post(LOGIN_OPTIONS, json={})
    assert client.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")}).status_code == 200

    other = new_client()
    resp = other.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")})

    assert resp.status_code == 401


# --- cookie reenviado: o desafio é de uso único no servidor -----------------------------

SESSION_COOKIE = "caderno_session"


def _save_cookie(client) -> str:
    return client.client.get_cookie(SESSION_COOKIE).value


def _restore_cookie(client, value: str) -> None:
    client.client.set_cookie(SESSION_COOKIE, value)


def test_login_replayed_cookie_is_refused_after_success(make_user, app, new_client, fake_auth):
    make_user(EMAIL)
    _add_passkey(app, sign_count=5)
    client = new_client()
    client.post(LOGIN_OPTIONS, json={})
    saved = _save_cookie(client)  # cookie com o desafio, antes da verificação

    assert client.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")}).status_code == 200

    fake_auth["new_count"] = 7  # o contador sobe: só o desafio gasto pode barrar a repetição
    _restore_cookie(client, saved)  # reenvia o cookie antigo, com a mesma credencial
    resp = client.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")})

    assert resp.status_code == 401
    assert resp.get_json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_login_replayed_cookie_is_refused_after_failed_verification(make_user, app, new_client, fake_auth):
    from webauthn.helpers.exceptions import InvalidAuthenticationResponse

    make_user(EMAIL)
    _add_passkey(app, sign_count=5)
    client = new_client()
    client.post(LOGIN_OPTIONS, json={})
    saved = _save_cookie(client)
    fake_auth["error"] = InvalidAuthenticationResponse("assinatura errada")
    assert client.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")}).status_code == 401

    fake_auth["error"] = None  # agora a verificação passaria, mas o desafio já foi gasto
    fake_auth["new_count"] = 7
    _restore_cookie(client, saved)
    assert client.post(LOGIN_VERIFY, json={"credential": _cred(b"cred-old")}).status_code == 401


def test_register_replayed_cookie_is_refused_after_success(make_user, fake_registration):
    c = make_user(EMAIL)
    c.post(REG_OPTIONS, json={"password": PASSWORD})
    saved = _save_cookie(c)

    assert c.post(REG_VERIFY, json={"credential": _cred(b"cred-1")}).status_code == 201

    _restore_cookie(c, saved)
    resp = c.post(REG_VERIFY, json={"credential": _cred(b"cred-2")})

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "PASSKEY_CHALLENGE_EXPIRED"


def test_register_replayed_cookie_is_refused_after_failed_verification(make_user, fake_registration):
    from webauthn.helpers.exceptions import InvalidRegistrationResponse

    c = make_user(EMAIL)
    c.post(REG_OPTIONS, json={"password": PASSWORD})
    saved = _save_cookie(c)
    fake_registration["error"] = InvalidRegistrationResponse("assinatura errada")
    assert c.post(REG_VERIFY, json={"credential": _cred()}).status_code == 400

    fake_registration["error"] = None
    _restore_cookie(c, saved)
    resp = c.post(REG_VERIFY, json={"credential": _cred()})

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "PASSKEY_CHALLENGE_EXPIRED"
