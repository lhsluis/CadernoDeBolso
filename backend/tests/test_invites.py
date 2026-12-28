"""Convites: estados (válido, usado, expirado, revogado, inválido), admin e CLI."""

from datetime import timedelta

from sqlalchemy import select

from domain.clock import utc_now
from extensions import db
from models import InviteCode, User

INVITES = "/api/v1/invites"
REGISTER = "/api/v1/auth/register"
PASSWORD = "Senha-Forte-123"


def _register(client, email, code, first_name="Ana"):
    return client.post(
        REGISTER,
        json={"first_name": first_name, "email": email, "password": PASSWORD, "invite_code": code},
    )


def _invite_row(app, code):
    with app.app_context():
        row = db.session.scalar(select(InviteCode).where(InviteCode.code == code))
        return {"used_at": row.used_at, "used_by_user_id": row.used_by_user_id, "revoked_at": row.revoked_at}


def test_valid_invite_registers_and_consumes(app, api, make_invite):
    code = make_invite()[0]

    resp = _register(api, "ana@exemplo.com", code)

    assert resp.status_code == 201
    body = resp.get_json()
    assert body["email"] == "ana@exemplo.com"
    assert body["week_start"] == 0
    assert "password_hash" not in body
    assert _invite_row(app, code)["used_at"] is not None


def test_used_invite_cannot_be_reused(api, new_client, make_invite):
    code = make_invite()[0]
    assert _register(api, "ana@exemplo.com", code).status_code == 201

    resp = _register(new_client(), "bia@exemplo.com", code)

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVITE_INVALID"


def test_expired_invite_is_refused(app, api, make_invite):
    code = make_invite(minutes=5)[0]
    with app.app_context():
        row = db.session.scalar(select(InviteCode).where(InviteCode.code == code))
        row.expires_at = utc_now() - timedelta(minutes=1)
        db.session.commit()

    resp = _register(api, "ana@exemplo.com", code)

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVITE_INVALID"


def test_revoked_invite_is_refused(make_user, api, make_invite):
    admin = make_user("admin@exemplo.com", admin=True)
    created = admin.post(INVITES, json={"count": 1}).get_json()[0]
    revoke = admin.delete(f"{INVITES}/{created['id']}")
    assert revoke.status_code == 204

    resp = _register(api, "ana@exemplo.com", created["code"])

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVITE_INVALID"


def test_unknown_or_malformed_invite_is_refused(api):
    resp = _register(api, "ana@exemplo.com", "ABCD-EFGH-JKLM")
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVITE_INVALID"

    resp = _register(api, "ana@exemplo.com", "codigo-errado")
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "VALIDATION_ERROR"
    assert "invite_code" in resp.get_json()["error"]["fields"]


def test_repeated_email_does_not_consume_invite(app, api, new_client, make_invite):
    first_code = make_invite()[0]
    assert _register(api, "ana@exemplo.com", first_code).status_code == 201

    fresh = make_invite()[0]
    resp = _register(new_client(), "ana@exemplo.com", fresh)

    assert resp.status_code == 409
    assert resp.get_json()["error"]["code"] == "EMAIL_TAKEN"
    assert _invite_row(app, fresh)["used_at"] is None


def test_regular_user_gets_forbidden(make_user):
    client = make_user("ana@exemplo.com")

    assert client.get(INVITES).status_code == 403
    assert client.post(INVITES, json={"count": 1}).status_code == 403


def test_admin_creates_and_lists_own_invites(make_user):
    admin = make_user("admin@exemplo.com", admin=True)

    created = admin.post(INVITES, json={"count": 2, "minutes": 60})
    assert created.status_code == 201
    assert len(created.get_json()) == 2
    assert created.get_json()[0]["status"] == "pending"

    listed = admin.get(INVITES).get_json()
    assert {item["code"] for item in listed} == {item["code"] for item in created.get_json()}


def test_admin_cannot_see_or_revoke_other_admins_invites(app, make_user):
    first = make_user("admin1@exemplo.com", admin=True)
    second = make_user("admin2@exemplo.com", admin=True)
    invite_id = first.post(INVITES, json={"count": 1}).get_json()[0]["id"]

    assert all(item["id"] != invite_id for item in second.get(INVITES).get_json())
    assert second.delete(f"{INVITES}/{invite_id}").status_code == 404
    assert first.get(INVITES).get_json()[0]["status"] == "pending"


def test_invite_status_used_shows_who_used_it(make_user, api):
    admin = make_user("admin@exemplo.com", admin=True)
    created = admin.post(INVITES, json={"count": 1}).get_json()[0]
    assert _register(api, "ana@exemplo.com", created["code"]).status_code == 201

    item = admin.get(INVITES).get_json()[0]

    assert item["status"] == "used"
    assert item["used_by"]["email"] == "ana@exemplo.com"


def test_missing_csrf_header_is_refused(api, make_user):
    make_user("ana@exemplo.com")

    resp = api.post("/api/v1/auth/login", json={"email": "ana@exemplo.com", "password": PASSWORD}, csrf=False)

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "CSRF_INVALID"


def test_cli_user_count_prints_only_the_number(app, make_user):
    runner = app.test_cli_runner()
    assert runner.invoke(args=["user", "count"]).output.strip() == "0"

    make_user("ana@exemplo.com")

    assert runner.invoke(args=["user", "count"]).output.strip() == "1"


def test_cli_promote_revoke_expires_pending_invites(app, make_user, user_id_of):
    admin = make_user("admin@exemplo.com", admin=True)
    admin.post(INVITES, json={"count": 2})
    result = app.test_cli_runner().invoke(args=["user", "promote", "admin@exemplo.com", "--revoke"])

    assert result.exit_code == 0
    assert "2 convite(s)" in result.output
    assert admin.get(INVITES).status_code == 403
    with app.app_context():
        assert db.session.scalar(select(User.is_admin).where(User.id == user_id_of("admin@exemplo.com"))) is False
