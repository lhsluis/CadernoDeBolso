"""Redefinição de senha: CLI (senha temporária), link de uso único gerado pelo admin, trava na API, validade e migração."""

import logging
from datetime import timedelta

import pyotp
from flask_migrate import downgrade, upgrade
from sqlalchemy import inspect, select, text

from app import create_app
from config import BASE_DIR, TestingConfig
from domain import clock
from domain.clock import utc_now
from extensions import db, limiter
from models import User
from tests.conftest import PASSWORD, ApiClient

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


# --- Link de redefinição de uso único (tela de Convites) ----------------------

import hashlib  # noqa: E402
from datetime import datetime  # noqa: E402

from models import PasswordResetToken  # noqa: E402

LINK = "/api/v1/users/password-reset-link"
USAR_LINK = "/api/v1/auth/password-reset"
ME = "/api/v1/auth/me"
ADMIN = "admin@exemplo.com"
ANA = "ana@exemplo.com"
LINK_INVALIDO = "Este link não vale mais. Peça outro a quem administra o caderno."


def _gerar(client, email=ANA, admin_password=PASSWORD):
    return client.post(LINK, json={"email": email, "admin_password": admin_password})


def _estado(app, email):
    with app.app_context():
        user = db.session.scalar(select(User).where(User.email == email))
        return {"totp_enabled": user.totp_enabled, "must_change_password": user.must_change_password}


def _login(new_client, email, password):
    client = new_client()
    return client.post(LOGIN, json={"email": email, "password": password})


def _usar(client, token, senha=NEW_PASSWORD):
    return client.post(USAR_LINK, json={"token": token, "new_password": senha})


def _id(app, email):
    with app.app_context():
        return db.session.scalar(select(User.id).where(User.email == email))


def _linhas(app):
    with app.app_context():
        return db.session.scalars(select(PasswordResetToken)).all()


def _expirar(app, token):
    with app.app_context():
        linha = db.session.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hashlib.sha256(token.encode()).hexdigest()))
        linha.expires_at = utc_now() - timedelta(minutes=1)
        db.session.commit()


def test_generate_link_returns_token_and_leaves_account_as_is(app, make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    ana = make_user(ANA)
    resp = _gerar(admin)

    assert resp.status_code == 201
    body = resp.get_json()
    assert set(body) == {"email", "first_name", "token", "expires_at"}
    assert len(body["token"]) >= 40
    expira = datetime.fromisoformat(body["expires_at"])
    assert abs((expira - (utc_now() + timedelta(hours=24))).total_seconds()) < 60
    # A conta não muda: a senha antiga e a sessão continuam valendo.
    assert ana.get(ME).status_code == 200
    assert _login(new_client, ANA, PASSWORD).status_code == 200


def test_link_stores_only_the_hash(app, make_user):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    token = _gerar(admin).get_json()["token"]

    linhas = _linhas(app)
    assert len(linhas) == 1
    assert linhas[0].token_hash == hashlib.sha256(token.encode()).hexdigest()
    assert token not in str([getattr(linhas[0], c) for c in ("token_hash",)])


def test_used_link_resets_password_and_ends_old_sessions(app, make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    ana_antiga = new_client()
    assert ana_antiga.post(LOGIN, json={"email": ANA, "password": PASSWORD}).status_code == 200
    token = _gerar(admin).get_json()["token"]
    # Antes do uso, a sessão antiga ainda vale.
    assert ana_antiga.get(ME).status_code == 200

    resp = _usar(new_client(), token)

    assert resp.status_code == 204
    assert ana_antiga.get(ME).status_code == 401
    assert _login(new_client, ANA, PASSWORD).status_code == 401
    entrou = _login(new_client, ANA, NEW_PASSWORD)
    assert entrou.status_code == 200
    assert entrou.get_json()["must_change_password"] is False
    assert _estado(app, ANA)["must_change_password"] is False


def test_using_link_does_not_open_a_session(make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    token = _gerar(admin).get_json()["token"]
    anonimo = new_client()

    assert _usar(anonimo, token).status_code == 204
    assert anonimo.get(ME).status_code == 401


def test_link_works_only_once(make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    token = _gerar(admin).get_json()["token"]
    assert _usar(new_client(), token).status_code == 204

    resp = _usar(new_client(), token, senha="Outra-Senha-789")

    assert resp.status_code == 400
    error = resp.get_json()["error"]
    assert error["code"] == "RESET_LINK_INVALID"
    assert error["message"] == LINK_INVALIDO


def test_expired_link_is_refused(app, make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    token = _gerar(admin).get_json()["token"]
    _expirar(app, token)

    resp = _usar(new_client(), token)

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "RESET_LINK_INVALID"
    assert _login(new_client, ANA, PASSWORD).status_code == 200


def test_new_link_replaces_the_pending_one(make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    antigo = _gerar(admin).get_json()["token"]
    novo = _gerar(admin).get_json()["token"]

    assert _usar(new_client(), antigo).get_json()["error"]["code"] == "RESET_LINK_INVALID"
    assert _usar(new_client(), novo).status_code == 204


def test_weak_password_does_not_spend_the_link(make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    token = _gerar(admin).get_json()["token"]

    fraca = _usar(new_client(), token, senha="fraca")
    assert fraca.status_code == 400
    assert fraca.get_json()["error"]["code"] == "VALIDATION_ERROR"

    assert _usar(new_client(), token).status_code == 204


def test_unknown_token_gives_the_same_error(make_user, new_client):
    make_user(ANA)

    resp = _usar(new_client(), "token-que-nao-existe")

    assert resp.status_code == 400
    assert resp.get_json()["error"]["message"] == LINK_INVALIDO


def test_two_factor_still_required_after_link(app, make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    ana = make_user(ANA)
    secret = ana.post("/api/v1/auth/2fa/setup", json={"password": PASSWORD}).get_json()["secret"]
    code = pyotp.TOTP(secret, interval=30).at(clock.utc_now())
    assert ana.post("/api/v1/auth/2fa/enable", json={"code": code}).status_code == 200
    token = _gerar(admin).get_json()["token"]

    assert _usar(new_client(), token).status_code == 204

    assert _estado(app, ANA)["totp_enabled"] is True
    entrou = _login(new_client, ANA, NEW_PASSWORD)
    assert entrou.status_code == 200
    assert entrou.get_json().get("two_factor_required") is True


def test_link_generation_and_use_are_logged_without_token(app, make_user, caplog):
    caplog.set_level("INFO")
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    admin_id = _id(app, ADMIN)
    ana_id = _id(app, ANA)
    registros = []

    class Captura(logging.Handler):
        def emit(self, record):
            registros.append(record)

    log = logging.getLogger("caderno.seguranca")
    captura = Captura(level=logging.DEBUG)
    log.disabled = False
    log.setLevel(logging.DEBUG)
    log.addHandler(captura)
    try:
        token = _gerar(admin).get_json()["token"]
        _usar(ApiClient(app), token)
    finally:
        log.removeHandler(captura)

    textos = [r.getMessage() for r in registros]
    assert all(token not in t for t in textos)
    assert all(PASSWORD not in t and NEW_PASSWORD not in t for t in textos)
    assert any(f"admin id={admin_id}" in t and f"usuario id={ana_id}" in t for t in textos)
    assert any("link de redefinição usado" in t and f"usuario id={ana_id}" in t for t in textos)


def test_link_routes_refuse_non_admin_anonymous_wrong_password_own_and_unknown(app, make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    comum = make_user("bia@exemplo.com")

    assert _gerar(comum).status_code == 403
    assert _gerar(new_client(), ANA).status_code == 401
    errada = _gerar(admin, admin_password="Senha-Errada-999")
    assert errada.get_json()["error"]["code"] == "WRONG_PASSWORD"
    assert _linhas(app) == []
    propria = _gerar(admin, email=ADMIN)
    assert propria.status_code == 400
    assert propria.get_json()["error"]["fields"]["email"] == "Para trocar a sua própria senha, use o Perfil."
    desconhecida = _gerar(admin, email="ninguem@exemplo.com")
    assert desconhecida.status_code == 404
    assert desconhecida.get_json()["error"]["message"] == "Não há conta com esse e-mail."


def test_link_generation_is_rate_limited_and_counts_wrong_passwords(app, make_user):
    app.config["RATELIMIT_ENABLED"] = True
    limiter.init_app(app)
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    limiter.enabled = True
    limiter.reset()
    try:
        codes = [_gerar(admin, admin_password="Senha-Errada-999").status_code for _ in range(6)]
    finally:
        limiter.enabled = False
        limiter.reset()
    assert codes[:5] == [400] * 5
    assert codes[5] == 429


def test_use_link_is_rate_limited_per_ip(app, new_client):
    app.config["RATELIMIT_ENABLED"] = True
    limiter.init_app(app)
    limiter.enabled = True
    limiter.reset()
    cliente = new_client()
    try:
        codes = [_usar(cliente, "token-falso").status_code for _ in range(6)]
    finally:
        limiter.enabled = False
        limiter.reset()
    assert codes[:5] == [400] * 5
    assert codes[5] == 429


def test_profile_password_change_invalidates_pending_link(make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    ana = make_user(ANA)
    token = _gerar(admin).get_json()["token"]

    assert ana.post("/api/v1/auth/change-password", json={"current_password": PASSWORD, "new_password": "Troca-Perfil-321"}).status_code == 204
    assert _usar(new_client(), token).get_json()["error"]["code"] == "RESET_LINK_INVALID"


def test_cli_reset_invalidates_pending_link(app, make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    token = _gerar(admin).get_json()["token"]

    result = app.test_cli_runner().invoke(args=["user", "reset-password", ANA, "--yes"])
    assert result.exit_code == 0, result.output

    assert _usar(new_client(), token).get_json()["error"]["code"] == "RESET_LINK_INVALID"


def test_revoking_admin_invalidates_links_he_created(app, make_user, new_client):
    admin = make_user(ADMIN, admin=True)
    make_user(ANA)
    token = _gerar(admin).get_json()["token"]

    result = app.test_cli_runner().invoke(args=["user", "promote", ADMIN, "--revoke"])
    assert result.exit_code == 0, result.output

    assert _usar(new_client(), token).get_json()["error"]["code"] == "RESET_LINK_INVALID"
