"""Sessão e senha: login genérico, troca de senha derruba outras sessões, perfil."""

PASSWORD = "Senha-Forte-123"
NEW_PASSWORD = "Outra-Senha-456"
LOGIN = "/api/v1/auth/login"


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
