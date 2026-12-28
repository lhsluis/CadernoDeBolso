"""2FA (TOTP): setup, ativação, login em duas etapas, reuso, código de recuperação, limite por usuário e sessões."""

from datetime import timedelta

import pyotp
import pytest
import sqlalchemy as sa

from domain import clock
from extensions import db, limiter
from models import RecoveryCode, User
from services import totp_crypto, two_factor_service
from tests.conftest import PASSWORD

SETUP = "/api/v1/auth/2fa/setup"
ENABLE = "/api/v1/auth/2fa/enable"
DISABLE = "/api/v1/auth/2fa/disable"
REGEN = "/api/v1/auth/2fa/recovery-codes/regenerate"
LOGIN = "/api/v1/auth/login"
LOGIN_2FA = "/api/v1/auth/login/2fa"
ME = "/api/v1/auth/me"
CHANGE_PASSWORD = "/api/v1/auth/change-password"
EMAIL = "ana@exemplo.com"


def _totp_now(secret: str) -> str:
    """Código do momento do relógio do projeto (o mesmo que o serviço confere)."""
    return pyotp.TOTP(secret, interval=30).at(clock.utc_now())


def _enable(client) -> tuple[str, list[str]]:
    """Ativa o 2FA da conta logada. Devolve (segredo, códigos de recuperação)."""
    secret = client.post(SETUP, json={"password": PASSWORD}).get_json()["secret"]
    resp = client.post(ENABLE, json={"code": _totp_now(secret)})
    assert resp.status_code == 200, resp.get_json()
    return secret, resp.get_json()["recovery_codes"]


def _password_login(new_client, email=EMAIL):
    client = new_client()
    resp = client.post(LOGIN, json={"email": email, "password": PASSWORD})
    assert resp.status_code == 200
    return client, resp.get_json()


@pytest.fixture
def clock_at(monkeypatch):
    state = {"now": clock.utc_now()}
    monkeypatch.setattr(clock, "utc_now", lambda: state["now"])

    def advance(delta):
        state["now"] = state["now"] + delta

    return advance


# --- configuração ----------------------------------------------------------------------


def test_setup_requires_password_and_stores_secret_encrypted(make_user, app):
    c = make_user(EMAIL)

    assert c.post(SETUP, json={"password": "errada-Senha-1"}).status_code == 400
    secret = c.post(SETUP, json={"password": PASSWORD}).get_json()["secret"]

    with app.app_context():
        stored = db.session.scalar(sa.select(User.totp_secret).where(User.email == EMAIL))
    assert stored != secret  # cifrado em repouso
    assert secret not in stored


def test_enable_returns_ten_recovery_codes_bumps_session_and_keeps_current_session(make_user, new_client):
    c = make_user(EMAIL)
    other, _ = _password_login(new_client)  # outra sessão, anterior à ativação
    secret, codes = _enable(c)

    assert len(codes) == 10
    assert all(len(code) == 9 and code[4] == "-" for code in codes)
    assert c.get(ME).get_json()["two_factor_enabled"] is True
    assert c.get(ME).status_code == 200  # a sessão atual continua
    assert other.get(ME).status_code == 401  # a outra caiu


def test_enable_rejects_wrong_code(make_user):
    c = make_user(EMAIL)
    c.post(SETUP, json={"password": PASSWORD})

    assert c.post(ENABLE, json={"code": "000000"}).status_code in (400, 409)


# --- login em duas etapas --------------------------------------------------------------


def test_password_login_with_2fa_does_not_open_session(make_user, new_client):
    c = make_user(EMAIL)
    secret, _ = _enable(c)

    other, body = _password_login(new_client)

    assert body == {"two_factor_required": True}
    assert other.get(ME).status_code == 401


def test_totp_completes_login_and_same_code_cannot_be_reused(make_user, new_client, clock_at):
    c = make_user(EMAIL)
    secret, _ = _enable(c)
    clock_at(timedelta(seconds=31))  # o código de ativação já foi usado neste passo
    code = _totp_now(secret)

    other, _ = _password_login(new_client)
    assert other.post(LOGIN_2FA, json={"code": code}).status_code == 200
    assert other.get(ME).status_code == 200

    again, _ = _password_login(new_client)
    resp = again.post(LOGIN_2FA, json={"code": code})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "TOTP_REUSED"


def test_recovery_code_works_once_and_is_stored_only_as_hash(make_user, new_client, app):
    c = make_user(EMAIL)
    _, codes = _enable(c)
    recovery = codes[0]

    with app.app_context():
        hashes = db.session.scalars(sa.select(RecoveryCode.code_hash)).all()
    assert all(recovery.replace("-", "").lower() not in h.lower() for h in hashes)

    first, _ = _password_login(new_client)
    assert first.post(LOGIN_2FA, json={"recovery_code": recovery}).status_code == 200

    second, _ = _password_login(new_client)
    resp = second.post(LOGIN_2FA, json={"recovery_code": recovery})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "RECOVERY_CODE_INVALID"


def test_two_factor_pending_state_expires_after_five_minutes(make_user, new_client, clock_at):
    c = make_user(EMAIL)
    secret, _ = _enable(c)
    other, _ = _password_login(new_client)

    clock_at(timedelta(minutes=6))
    resp = other.post(LOGIN_2FA, json={"code": _totp_now(secret)})

    assert resp.status_code == 401
    assert resp.get_json()["error"]["code"] == "TWO_FACTOR_PENDING_EXPIRED"


def test_failures_lock_the_user_across_sessions_and_unlock_after_fifteen_minutes(
    make_user, new_client, clock_at, app
):
    c = make_user(EMAIL)
    secret, _ = _enable(c)
    clock_at(timedelta(seconds=31))
    for _ in range(5):
        attempt, _ = _password_login(new_client)  # cada tentativa numa sessão nova: o limite é por usuário
        assert attempt.post(LOGIN_2FA, json={"code": "000000"}).status_code == 400

    locked, _ = _password_login(new_client)
    resp = locked.post(LOGIN_2FA, json={"code": _totp_now(secret)})
    assert resp.status_code == 429
    assert resp.get_json()["error"]["code"] == "RATE_LIMITED"

    clock_at(timedelta(minutes=16))
    fresh, _ = _password_login(new_client)
    assert fresh.post(LOGIN_2FA, json={"code": _totp_now(secret)}).status_code == 200


def test_successful_login_resets_the_failure_counter(make_user, new_client, app, clock_at):
    c = make_user(EMAIL)
    secret, _ = _enable(c)
    clock_at(timedelta(seconds=31))
    for _ in range(3):
        attempt, _ = _password_login(new_client)
        attempt.post(LOGIN_2FA, json={"code": "000000"})
    ok, _ = _password_login(new_client)
    assert ok.post(LOGIN_2FA, json={"code": _totp_now(secret)}).status_code == 200

    with app.app_context():
        assert db.session.scalar(sa.select(User.totp_fail_count).where(User.email == EMAIL)) == 0


def test_wrong_secret_key_gives_clear_error_not_500(app):
    with app.app_context():
        token = totp_crypto.encrypt("JBSWY3DPEHPK3PXP")
        app.config["SECRET_KEY"] = "outra-chave-bem-diferente-para-o-teste-0123456789"
        with pytest.raises(Exception) as info:
            totp_crypto.decrypt(token)
        assert "InvalidToken" in type(info.value).__name__
        app.config["SECRET_KEY"] = "test-secret-key-fixa-apenas-para-testes-0123456789"


# --- desativar, regenerar e reautenticação --------------------------------------------


def test_disable_requires_password_and_proof_then_bumps_sessions(make_user, new_client, clock_at):
    c = make_user(EMAIL)
    secret, codes = _enable(c)
    clock_at(timedelta(seconds=31))
    other, _ = _password_login(new_client)  # outra sessão (com 2FA já ativo, por senha: pendente)
    assert c.post(DISABLE, json={"password": "errada-Senha-1", "code": _totp_now(secret)}).status_code == 400
    assert c.post(DISABLE, json={"password": PASSWORD}).status_code == 400  # sem prova

    resp = c.post(DISABLE, json={"password": PASSWORD, "code": _totp_now(secret)})

    assert resp.status_code == 200
    assert resp.get_json()["two_factor_enabled"] is False
    assert c.get(ME).status_code == 200
    assert other.get(ME).status_code == 401


def test_regenerate_codes_replaces_old_ones(make_user, new_client):
    c = make_user(EMAIL)
    secret, old = _enable(c)

    resp = c.post(REGEN, json={"password": PASSWORD, "recovery_code": old[0]})

    assert resp.status_code == 200
    new = resp.get_json()["recovery_codes"]
    assert len(new) == 10 and set(new) != set(old)
    other, _ = _password_login(new_client)
    assert other.post(LOGIN_2FA, json={"recovery_code": old[1]}).status_code == 400


def test_change_password_also_bumps_session_version_with_2fa(make_user, new_client):
    c = make_user(EMAIL)
    _enable(c)
    other, _ = _password_login(new_client)

    assert c.post(CHANGE_PASSWORD, json={"current_password": PASSWORD, "new_password": "Outra-Senha-456"}).status_code == 204
    assert other.get(ME).status_code == 401
    assert c.get(ME).status_code == 200


def test_cli_disable_2fa_removes_it(app, make_user):
    c = make_user(EMAIL)
    _enable(c)

    result = app.test_cli_runner().invoke(args=["user", "disable-2fa", EMAIL])

    assert result.exit_code == 0
    assert "2FA desativado" in result.output
    with app.app_context():
        assert db.session.scalar(sa.select(User.totp_enabled).where(User.email == EMAIL)) is False


def test_pending_cookie_replayed_after_login_is_refused_even_with_a_new_code(make_user, new_client, clock_at):
    c = make_user(EMAIL)
    secret, _ = _enable(c)
    clock_at(timedelta(seconds=31))
    client, _ = _password_login(new_client)
    saved = client.client.get_cookie("caderno_session").value  # estado pendente, antes do código
    assert client.post(LOGIN_2FA, json={"code": _totp_now(secret)}).status_code == 200

    client.client.set_cookie("caderno_session", saved)  # reenvia o cookie pendente antigo
    clock_at(timedelta(seconds=31))  # código novo, de outro passo
    resp = client.post(LOGIN_2FA, json={"code": _totp_now(secret)})

    assert resp.status_code == 401
    assert resp.get_json()["error"]["code"] == "TWO_FACTOR_PENDING_EXPIRED"


def test_pending_cookie_replayed_without_code_opens_nothing(make_user, new_client, clock_at):
    c = make_user(EMAIL)
    _enable(c)
    client, _ = _password_login(new_client)
    saved = client.client.get_cookie("caderno_session").value

    client.client.set_cookie("caderno_session", saved)
    assert client.post(LOGIN_2FA, json={}).status_code == 400  # sem prova: nem chega ao serviço
    assert client.get(ME).status_code == 401


def test_wrong_code_keeps_pending_so_the_user_can_retry(make_user, new_client, clock_at):
    c = make_user(EMAIL)
    secret, _ = _enable(c)
    clock_at(timedelta(seconds=31))
    client, _ = _password_login(new_client)

    assert client.post(LOGIN_2FA, json={"code": "000000"}).status_code == 400
    assert client.post(LOGIN_2FA, json={"code": _totp_now(secret)}).status_code == 200
