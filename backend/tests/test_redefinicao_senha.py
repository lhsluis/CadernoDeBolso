"""Redefinição de senha pelo administrador (flask user reset-password): CLI, trava na API, validade e migração."""

import logging
from datetime import timedelta

import pyotp
import pytest
from flask_migrate import downgrade, upgrade
from sqlalchemy import inspect, select, text

from app import create_app
from config import BASE_DIR, TestingConfig
from domain import clock
from domain.clock import utc_now
from extensions import db
from models import User
from tests.conftest import PASSWORD

LOGIN = "/api/v1/auth/login"
CHANGE = "/api/v1/auth/change-password"
NEW_PASSWORD = "Nova-Senha-456"
EMAIL = "ana@exemplo.com"


def _reset_via_cli(app, email=EMAIL, extra=("--yes",)):
    return app.test_cli_runner().invoke(args=["user", "reset-password", email, *extra])


def _temp_password(output: str) -> str:
    for linha in output.splitlines():
        if linha.startswith("Senha temporária de"):
            return linha.split(": ", 1)[1].strip()
    raise AssertionError(f"senha temporária não apareceu na saída: {output!r}")


def _user(app, email=EMAIL) -> User:
    with app.app_context():
        return db.session.scalar(select(User).where(User.email == email))


def test_reset_prints_strong_temporary_password_once_and_user_must_change(app, make_user):
    make_user(EMAIL)
    result = _reset_via_cli(app)
    assert result.exit_code == 0, result.output
    temporaria = _temp_password(result.output)
    assert len(temporaria) >= 16
    assert any(c.islower() for c in temporaria) and any(c.isupper() for c in temporaria)
    assert any(c.isdigit() for c in temporaria) and any(not c.isalnum() for c in temporaria)

    user = _user(app)
    assert user.must_change_password is True
    assert user.temp_password_until is not None


def test_reset_does_not_accept_password_as_argument(app, make_user):
    make_user(EMAIL)
    result = app.test_cli_runner().invoke(args=["user", "reset-password", EMAIL, "--senha", "x", "--yes"])
    assert result.exit_code != 0


def test_reset_asks_for_confirmation_without_yes(app, make_user):
    make_user(EMAIL)
    before = _user(app).password_hash
    result = app.test_cli_runner().invoke(args=["user", "reset-password", EMAIL], input="n\n")
    assert result.exit_code != 0
    assert _user(app).password_hash == before
    assert _user(app).must_change_password is False


def test_reset_unknown_user_fails(app):
    result = _reset_via_cli(app, email="ninguem@exemplo.com")
    assert result.exit_code != 0
    assert "não encontrado" in result.output


def test_reset_ends_other_sessions(make_user, new_client, app):
    first = make_user(EMAIL)
    other = new_client()
    assert other.post(LOGIN, json={"email": EMAIL, "password": PASSWORD}).status_code == 200
    assert other.get("/api/v1/auth/me").status_code == 200

    _reset_via_cli(app)

    assert other.get("/api/v1/auth/me").status_code == 401
    assert first.get("/api/v1/auth/me").status_code == 401


def test_reset_never_writes_password_to_log(app, make_user):
    make_user(EMAIL)
    registros = []

    class Captura(logging.Handler):
        def emit(self, record):
            registros.append(record)

    # Handler próprio: o fileConfig do migrations/env.py pode desligar loggers existentes depois de uma migração.
    log = logging.getLogger("caderno.seguranca")
    captura = Captura(level=logging.DEBUG)
    log.disabled = False
    log.setLevel(logging.DEBUG)
    log.addHandler(captura)
    try:
        temporaria = _temp_password(_reset_via_cli(app).output)
    finally:
        log.removeHandler(captura)
    assert registros, "o evento de segurança precisa ser registrado"
    assert all(temporaria not in r.getMessage() for r in registros)
    assert all(temporaria not in str(r.args) for r in registros)


def test_login_with_temporary_password_then_api_is_blocked_until_change(app, make_user, new_client):
    make_user(EMAIL)
    temporaria = _temp_password(_reset_via_cli(app).output)

    client = new_client()
    resp = client.post(LOGIN, json={"email": EMAIL, "password": temporaria})
    assert resp.status_code == 200
    assert resp.get_json()["must_change_password"] is True

    # Bloqueadas: qualquer rota de conteúdo e as de conta fora da troca.
    for metodo, url in [
        ("get", "/api/v1/activities?start=2026-01-01&end=2026-01-31"),
        ("get", "/api/v1/categories"),
        ("get", "/api/v1/auth/passkeys"),
        ("get", "/api/v1/weather"),
    ]:
        resp = getattr(client, metodo)(url)
        assert resp.status_code == 403, (url, resp.status_code)
        assert resp.get_json()["error"]["code"] == "PASSWORD_CHANGE_REQUIRED"

    # Liberadas: ver a sessão, trocar a senha e sair.
    assert client.get("/api/v1/auth/me").status_code == 200
    assert client.get("/api/v1/auth/csrf").status_code == 200


def test_change_password_requires_new_password_different_from_temporary(app, make_user, new_client):
    make_user(EMAIL)
    temporaria = _temp_password(_reset_via_cli(app).output)
    client = new_client()
    client.post(LOGIN, json={"email": EMAIL, "password": temporaria})

    resp = client.post(CHANGE, json={"current_password": temporaria, "new_password": temporaria})
    assert resp.status_code == 400
    assert "new_password" in resp.get_json()["error"]["fields"]
    assert _user(app).must_change_password is True


def test_change_password_releases_the_api_and_clears_flag(app, make_user, new_client):
    make_user(EMAIL)
    temporaria = _temp_password(_reset_via_cli(app).output)
    client = new_client()
    client.post(LOGIN, json={"email": EMAIL, "password": temporaria})

    resp = client.post(CHANGE, json={"current_password": temporaria, "new_password": NEW_PASSWORD})
    assert resp.status_code == 204
    assert client.get("/api/v1/categories").status_code == 200

    user = _user(app)
    assert user.must_change_password is False
    assert user.temp_password_until is None

    # A senha nova entra; a temporária não entra mais.
    fresh = new_client()
    assert fresh.post(LOGIN, json={"email": EMAIL, "password": temporaria}).status_code == 401
    assert fresh.post(LOGIN, json={"email": EMAIL, "password": NEW_PASSWORD}).status_code == 200


def test_temporary_password_expires_after_24_hours(app, make_user, new_client):
    make_user(EMAIL)
    temporaria = _temp_password(_reset_via_cli(app).output)
    with app.app_context():
        user = db.session.scalar(select(User).where(User.email == EMAIL))
        user.temp_password_until = utc_now() - timedelta(seconds=1)
        db.session.commit()

    resp = new_client().post(LOGIN, json={"email": EMAIL, "password": temporaria})
    assert resp.status_code == 401
    assert resp.get_json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_open_session_with_expired_temporary_password_is_closed(app, make_user, new_client):
    make_user(EMAIL)
    temporaria = _temp_password(_reset_via_cli(app).output)
    client = new_client()
    assert client.post(LOGIN, json={"email": EMAIL, "password": temporaria}).status_code == 200
    with app.app_context():
        user = db.session.scalar(select(User).where(User.email == EMAIL))
        user.temp_password_until = utc_now() - timedelta(minutes=1)
        db.session.commit()
    assert client.get("/api/v1/auth/me").status_code == 401


def test_reset_keeps_two_factor_and_passkeys_untouched(app, make_user):
    make_user(EMAIL)
    with app.app_context():
        user = db.session.scalar(select(User).where(User.email == EMAIL))
        user.totp_enabled = True
        user.totp_secret = "segredo-de-teste"
        db.session.commit()
    _reset_via_cli(app)
    user = _user(app)
    assert user.totp_enabled is True
    assert user.totp_secret == "segredo-de-teste"


def test_only_additive_migration_keeps_activities_and_users(tmp_path, monkeypatch):
    """Upgrade e downgrade com dados: nenhuma linha some e as colunas novas existem só enquanto o head estiver."""
    url = "sqlite:///" + (tmp_path / "reset.db").as_posix()
    monkeypatch.setattr(TestingConfig, "SQLALCHEMY_DATABASE_URI", url)
    application = create_app("testing")
    migrations = str(BASE_DIR / "migrations")
    with application.app_context():
        upgrade(directory=migrations, revision="f3a1c9e2b7d4")
        db.session.execute(text(
            "INSERT INTO users (id,email,password_hash,first_name,last_name,is_admin,session_version,week_start,created_at) "
            "VALUES (1,'ana@exemplo.com','x','Ana','',1,1,0,'2026-01-01 00:00:00')"
        ))
        db.session.execute(text(
            "INSERT INTO categories (id,user_id,name,name_key,color,position,created_at,updated_at) "
            "VALUES (1,1,'Saúde','saude','#f4c2c2',0,'2026-01-01 00:00:00','2026-01-01 00:00:00')"
        ))
        db.session.execute(text(
            "INSERT INTO activities (id,user_id,title,note,search_key,date,category_id,position,freq,\"interval\",weekdays,"
            "created_at,updated_at) VALUES (1,1,'Dentista','','dentista','2026-01-05',1,0,'monthly',1,'',"
            "'2026-01-01 00:00:00','2026-01-01 00:00:00')"
        ))
        db.session.commit()
        antes = {t: db.session.execute(text(f"SELECT COUNT(*) FROM {t}")).scalar() for t in ("users", "activities", "categories")}

        upgrade(directory=migrations)
        colunas = {c["name"] for c in inspect(db.engine).get_columns("users")}
        assert {"must_change_password", "temp_password_until"} <= colunas
        depois_up = {t: db.session.execute(text(f"SELECT COUNT(*) FROM {t}")).scalar() for t in antes}
        assert depois_up == antes
        assert db.session.execute(text("SELECT must_change_password FROM users WHERE id=1")).scalar() == 0

        downgrade(directory=migrations, revision="f3a1c9e2b7d4")
        colunas = {c["name"] for c in inspect(db.engine).get_columns("users")}
        assert "must_change_password" not in colunas and "temp_password_until" not in colunas
        depois_down = {t: db.session.execute(text(f"SELECT COUNT(*) FROM {t}")).scalar() for t in antes}
        assert depois_down == antes
        db.session.remove()
        db.engine.dispose()


def test_two_factor_login_with_temporary_password_then_change_is_forced(app, make_user, new_client):
    """Com 2FA: a senha temporária não abre sessão sozinha; o código do app é pedido e depois a troca é obrigatória."""
    from tests.test_two_factor import _enable  # helpers do 2FA

    owner = make_user(EMAIL)
    segredo, _codigos = _enable(owner)
    temporaria = _temp_password(_reset_via_cli(app).output)

    client = new_client()
    resp = client.post(LOGIN, json={"email": EMAIL, "password": temporaria})
    assert resp.status_code == 200
    assert resp.get_json().get("two_factor_required") is True
    assert client.get("/api/v1/auth/me").status_code == 401

    # O código usado na ativação não vale de novo (proteção contra repetição): usa o do intervalo seguinte.
    proximo = pyotp.TOTP(segredo, interval=30).at(clock.utc_now() + timedelta(seconds=30))
    resp = client.post("/api/v1/auth/login/2fa", json={"code": proximo})
    assert resp.status_code == 200
    assert resp.get_json()["must_change_password"] is True
    assert client.get("/api/v1/categories").status_code == 403
    assert client.get("/api/v1/auth/me").status_code == 200
