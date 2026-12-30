"""Notas de diário: CRUD, ordem, intervalo, resumo, validações, limites, emoji, isolamento,
login, CSRF, senha temporária, cascata na conta e migração."""

import logging
from datetime import date, datetime, timedelta, timezone

import pytest
from flask_migrate import downgrade, upgrade
from sqlalchemy import delete, inspect, select, text

from app import create_app
from config import BASE_DIR, TestingConfig
from extensions import db
from models import DiaryEntry, User

DIARY = "/api/v1/diary"
EMAIL = "ana@exemplo.com"
OUTRO = "bia@exemplo.com"


def _create(client, date_str="2027-03-10", title="Dia bom", body="Corpo da nota.", **extra):
    payload = {"date": date_str, "title": title, "body": body}
    payload.update(extra)
    return client.post(DIARY, json=payload)


def _new(client, **kwargs):
    resp = _create(client, **kwargs)
    assert resp.status_code == 201, resp.get_json()
    return resp.get_json()


def _error_code(resp):
    return resp.get_json()["error"]["code"]


# ---------- CRUD ----------

def test_create_get_patch_delete(make_user):
    c = make_user(EMAIL)
    created = _new(c)
    assert set(created) == {"id", "date", "title", "body", "excerpt", "created_at", "updated_at"}
    assert created["date"] == "2027-03-10" and created["title"] == "Dia bom"
    assert created["body"] == "Corpo da nota." and created["excerpt"] == "Corpo da nota."

    got = c.get(f"{DIARY}/{created['id']}").get_json()
    assert got["body"] == "Corpo da nota."

    patched = c.patch(f"{DIARY}/{created['id']}", json={"title": "Novo título", "date": "2027-03-11"})
    assert patched.status_code == 200
    body = patched.get_json()
    assert body["title"] == "Novo título" and body["date"] == "2027-03-11" and body["body"] == "Corpo da nota."

    assert c.patch(f"{DIARY}/{created['id']}", json={"body": "Outro corpo"}).get_json()["body"] == "Outro corpo"

    assert c.delete(f"{DIARY}/{created['id']}").status_code == 204
    assert c.get(f"{DIARY}/{created['id']}").status_code == 404


def test_list_without_summary_body_and_with_excerpt(make_user):
    c = make_user(EMAIL)
    _new(c, body="primeira linha\n\n   segunda   linha")
    item = c.get(DIARY).get_json()[0]
    assert "body" not in item
    assert item["excerpt"] == "primeira linha segunda linha"


def test_excerpt_limited_to_120_code_points_and_skips_leading_blank_space(make_user):
    c = make_user(EMAIL)
    longo = _new(c, body="a" * 200)
    assert c.get(DIARY).get_json()[0]["excerpt"] == "a" * 120
    assert longo["body"] == "a" * 200

    # Mais espaço no começo que o pedaço lido: o resumo ainda acha o texto.
    _new(c, date_str="2027-03-11", body=" " * 1000 + "texto depois dos espaços")
    resumo = [i for i in c.get(DIARY).get_json() if i["date"] == "2027-03-11"][0]
    assert resumo["excerpt"] == "texto depois dos espaços"


# ---------- ordem e intervalo ----------

def test_list_all_is_date_desc_then_created_desc_then_id_desc(make_user):
    c = make_user(EMAIL)
    a = _new(c, date_str="2027-03-01", title="a1")
    b = _new(c, date_str="2027-03-05", title="b1")
    d = _new(c, date_str="2027-03-05", title="b2")
    titulos = [i["title"] for i in c.get(DIARY).get_json()]
    assert titulos == ["b2", "b1", "a1"]
    assert [i["id"] for i in c.get(DIARY).get_json()] == [d["id"], b["id"], a["id"]]


def test_range_is_date_asc_then_created_asc_then_id_asc(make_user):
    c = make_user(EMAIL)
    fora = _new(c, date_str="2027-02-28", title="fora")
    x = _new(c, date_str="2027-03-05", title="x")
    y = _new(c, date_str="2027-03-01", title="y")
    z = _new(c, date_str="2027-03-05", title="z")
    resp = c.get(f"{DIARY}?from=2027-03-01&to=2027-03-05")
    assert resp.status_code == 200
    assert [i["id"] for i in resp.get_json()] == [y["id"], x["id"], z["id"]]
    assert fora["id"] not in [i["id"] for i in resp.get_json()]


def test_list_with_only_one_range_parameter_is_400(make_user):
    c = make_user(EMAIL)
    assert c.get(f"{DIARY}?from=2027-03-01").status_code == 400
    assert c.get(f"{DIARY}?to=2027-03-05").status_code == 400
    assert c.get(f"{DIARY}?from=2027-03-01&to=2028-12-01").status_code == 400  # mais de 372 dias
    assert c.get(f"{DIARY}?from=xx&to=2027-03-05").status_code == 400


# ---------- validações ----------

def test_title_rules(make_user):
    c = make_user(EMAIL)
    assert _create(c, title="").status_code == 400
    assert _create(c, title="   ").status_code == 400
    assert _create(c, title="x" * 121).status_code == 400
    assert _create(c, title="x" * 120).status_code == 201
    quebrado = _new(c, date_str="2027-03-12", title="  linha um\nlinha dois  ")
    assert quebrado["title"] == "linha um linha dois"
    assert _create(c, title=None).status_code == 400


def test_body_rules_and_line_breaks_are_kept(make_user):
    c = make_user(EMAIL)
    assert _create(c, body="").status_code == 400
    assert _create(c, body=" \n\t ").status_code == 400
    assert _create(c, body="x" * 20001).status_code == 400
    texto = "Primeira\r\n\r\n    recuado no meio\nfim"
    nota = _new(c, body=texto)
    assert nota["body"] == "Primeira\n\n    recuado no meio\nfim"
    lida = c.get(f"{DIARY}/{nota['id']}").get_json()
    assert lida["body"] == "Primeira\n\n    recuado no meio\nfim"


def test_patch_rejects_null_unknown_fields_and_bad_values(make_user):
    c = make_user(EMAIL)
    nota = _new(c)
    url = f"{DIARY}/{nota['id']}"
    assert c.patch(url, json={"title": None}).status_code == 400
    assert c.patch(url, json={"body": None}).status_code == 400
    assert c.patch(url, json={"date": None}).status_code == 400
    assert c.patch(url, json={"color": "#fff"}).status_code == 400
    assert c.patch(url, json={"body": "   "}).status_code == 400
    assert c.post(DIARY, json={"date": "2027-13-01", "title": "t", "body": "b"}).status_code == 400
    assert c.post(DIARY, json={"date": "2027-03-10", "title": "t"}).status_code == 400
    assert c.get(url).get_json()["body"] == "Corpo da nota."


def test_emoji_and_twenty_thousand_chars_body_pass(make_user):
    c = make_user(EMAIL)
    corpo = "😀" * 20000  # 20000 code points, cada um 4 bytes em UTF-8
    nota = _new(c, title="😀" * 120, body=corpo)
    assert nota["body"] == corpo
    assert c.get(f"{DIARY}/{nota['id']}").get_json()["body"] == corpo
    assert _create(c, body="😀" * 20001).status_code == 400
    assert c.get(DIARY).get_json()[0]["excerpt"] == "😀" * 120


# ---------- limites ----------

def test_twenty_per_day_and_move_respects_it(make_user):
    c = make_user(EMAIL)
    for i in range(20):
        _new(c, title=f"n{i}")
    recusada = _create(c)
    assert recusada.status_code == 409
    assert _error_code(recusada) == "DIARY_LIMIT_REACHED"
    assert "20" in recusada.get_json()["error"]["message"]

    outra = _new(c, date_str="2027-03-11")
    resp = c.patch(f"{DIARY}/{outra['id']}", json={"date": "2027-03-10"})
    assert resp.status_code == 409 and _error_code(resp) == "DIARY_LIMIT_REACHED"
    # Editar sem mudar de dia não conta como mais uma
    assert c.patch(f"{DIARY}/{outra['id']}", json={"title": "ok"}).status_code == 200


def test_account_limit_of_5000(app, make_user, user_id_of):
    c = make_user(EMAIL)
    uid = user_id_of(EMAIL)
    with app.app_context():
        # Espalha por dias: o limite por dia não é o que está sendo testado aqui.
        agora = datetime(2027, 1, 1, tzinfo=timezone.utc)
        db.session.add_all(
            DiaryEntry(user_id=uid, date=date(2000 + i // 365, 1, 1) + timedelta(days=i % 365), title="t",
                       body="b", created_at=agora, updated_at=agora)
            for i in range(5000)
        )
        db.session.commit()
    resp = _create(c, date_str="2027-06-01")
    assert resp.status_code == 409 and _error_code(resp) == "DIARY_LIMIT_REACHED"
    assert "5000" in resp.get_json()["error"]["message"]


# ---------- isolamento ----------

def test_notes_are_isolated_between_users(make_user, user_id_of):
    ana = make_user(EMAIL)
    bia = make_user(OUTRO)
    nota = _new(ana, body="segredo da Ana")
    url = f"{DIARY}/{nota['id']}"
    assert bia.get(DIARY).get_json() == []
    assert bia.get(f"{DIARY}?from=2027-03-01&to=2027-03-31").get_json() == []
    assert bia.get(url).status_code == 404
    assert bia.patch(url, json={"title": "invadiu"}).status_code == 404
    assert bia.patch(url, json={"date": "2027-04-01"}).status_code == 404
    assert bia.delete(url).status_code == 404
    assert ana.get(url).get_json()["title"] == "Dia bom"
    assert ana.get(url).get_json()["body"] == "segredo da Ana"


def test_inexistent_is_404(make_user):
    c = make_user(EMAIL)
    assert c.get(f"{DIARY}/999999").status_code == 404
    assert c.patch(f"{DIARY}/999999", json={"title": "x"}).status_code == 404
    assert c.delete(f"{DIARY}/999999").status_code == 404


# ---------- login, CSRF, senha temporária ----------

def test_without_login_is_401(api):
    assert api.get(DIARY).status_code == 401
    assert api.get(f"{DIARY}/1").status_code == 401
    assert _create(api).status_code == 401
    assert api.patch(f"{DIARY}/1", json={"title": "x"}).status_code == 401
    assert api.delete(f"{DIARY}/1").status_code == 401


def test_without_csrf_is_400(make_user):
    c = make_user(EMAIL)
    nota = _new(c)
    assert c.post(DIARY, json={"date": "2027-03-10", "title": "t", "body": "b"}, csrf=False).status_code == 400
    assert c.client.patch(f"{DIARY}/{nota['id']}", json={"title": "x"}).status_code == 400
    assert c.client.delete(f"{DIARY}/{nota['id']}").status_code == 400


def test_temporary_password_blocks_diary(app, make_user, new_client):
    make_user(EMAIL)
    with app.app_context():
        user = db.session.scalar(select(User).where(User.email == EMAIL))
        user.must_change_password = True
        db.session.commit()
    client = new_client()
    assert client.post("/api/v1/auth/login", json={"email": EMAIL, "password": "Senha-Forte-123"}).status_code == 200
    for metodo, url in [("get", DIARY), ("get", f"{DIARY}/1"), ("post", DIARY), ("delete", f"{DIARY}/1")]:
        if metodo == "post":
            resp = client.client.post(DIARY, json={"date": "2027-03-10", "title": "t", "body": "b"},
                                      headers={"X-CSRFToken": client.csrf()})
        else:
            resp = getattr(client, metodo)(url)
        assert resp.status_code == 403, (url, resp.status_code)
        assert resp.get_json()["error"]["code"] == "PASSWORD_CHANGE_REQUIRED"


# ---------- conta, log ----------

def test_deleting_account_cascades_to_diary(app, make_user, user_id_of):
    c = make_user(EMAIL)
    _new(c)
    _new(c, date_str="2027-03-11")
    uid = user_id_of(EMAIL)
    with app.app_context():
        db.session.execute(delete(User).where(User.id == uid))
        db.session.commit()
        assert db.session.scalar(select(DiaryEntry.id).where(DiaryEntry.user_id == uid)) is None


def test_body_never_goes_to_log(make_user, caplog):
    c = make_user(EMAIL)
    marcador = "TEXTO-SECRETO-DO-DIARIO-42"
    with caplog.at_level(logging.DEBUG):
        nota = _new(c, body=marcador)
        c.patch(f"{DIARY}/{nota['id']}", json={"body": marcador + " 2"})
        c.get(f"{DIARY}/{nota['id']}")
        c.delete(f"{DIARY}/{nota['id']}")
    assert marcador not in caplog.text


# ---------- migração ----------

PREVIOUS = "a7c4e1f9b2d8"
HEAD = "b8d2f6a0c3e5"
MIGRATIONS = str(BASE_DIR / "migrations")


@pytest.fixture
def file_app(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "diario.db").as_posix()
    monkeypatch.setattr(TestingConfig, "SQLALCHEMY_DATABASE_URI", url)
    application = create_app("testing")
    yield application
    with application.app_context():
        db.session.remove()
        db.engine.dispose()


def test_migration_up_and_down_keeps_other_data(file_app):
    with file_app.app_context():
        upgrade(directory=MIGRATIONS, revision=PREVIOUS)
        db.session.execute(text(
            "INSERT INTO users (id, email, password_hash, first_name, last_name, is_admin, "
            "session_version, week_start, created_at) VALUES "
            "(1, 'ana@exemplo.com', 'x', 'Ana', '', 0, 1, 0, '2026-01-01 00:00:00')"
        ))
        db.session.execute(text(
            "INSERT INTO notes (user_id, scope, date, text, color, position, stickers, created_at, updated_at) "
            "VALUES (1, 'day', '2026-03-05', 'post-it antigo', '#f2de9b', 0, '[]', "
            "'2026-01-01 00:00:00', '2026-01-01 00:00:00')"
        ))
        db.session.commit()

        upgrade(directory=MIGRATIONS, revision=HEAD)
        assert "diary_entries" in inspect(db.engine).get_table_names()
        db.session.execute(text(
            "INSERT INTO diary_entries (user_id, date, title, body, created_at, updated_at) "
            "VALUES (1, '2026-03-05', 'Título', 'Corpo', '2026-01-01 00:00:00', '2026-01-01 00:00:00')"
        ))
        db.session.commit()
        db.session.remove()

        downgrade(directory=MIGRATIONS, revision=PREVIOUS)
        assert "diary_entries" not in inspect(db.engine).get_table_names()
        texto = db.session.execute(text("SELECT text FROM notes WHERE user_id = 1")).scalar()
        assert texto == "post-it antigo"
        db.session.remove()

        upgrade(directory=MIGRATIONS, revision=HEAD)
        assert "diary_entries" in inspect(db.engine).get_table_names()
        assert db.session.execute(text("SELECT COUNT(*) FROM diary_entries")).scalar() == 0
        assert db.session.execute(text("SELECT COUNT(*) FROM notes")).scalar() == 1
