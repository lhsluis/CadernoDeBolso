"""Adesivos soltos: âncora por página (semana nas duas preferências), limite de 20, validação,
isolamento entre contas e cascata com o usuário, e a migração c5b9e3d7a2f1 (upgrade e downgrade com dados)."""

from datetime import date

import pytest
from flask_migrate import downgrade, upgrade
from sqlalchemy import inspect, select, text

from app import create_app
from domain.clock import utc_now
from config import BASE_DIR, TestingConfig
from extensions import db
from models import PageSticker, User

SOLTOS = "/api/v1/page-stickers"
AUTH_ME = "/api/v1/auth/me"
PREVIOUS = "a4e8d2c1f7b9"
HEAD = "c5b9e3d7a2f1"
MIGRATIONS = str(BASE_DIR / "migrations")


def _corpo(**extra):
    corpo = {"tipo": "dia", "data": "2026-03-05", "emoji": "🌻", "regiao": "cabecalho", "x": 0.5, "y": 0.25}
    corpo.update(extra)
    return corpo


def _set_week_start(client, value):
    assert client.patch(AUTH_ME, json={"week_start": value}).status_code == 200


def _criar(client, **extra):
    return client.post(SOLTOS, json=_corpo(**extra))


def test_create_and_list_contract_shape(make_user):
    c = make_user("ana@exemplo.com")
    resp = _criar(c, giro=-15, tamanho="grande")

    assert resp.status_code == 201
    item = resp.get_json()
    assert set(item) == {"id", "tipo", "data", "regiao", "x", "y", "tamanho", "giro", "ordem", "emoji"}
    assert item["data"] == "2026-03-05"
    assert item["tamanho"] == "grande" and item["giro"] == -15
    listed = c.get(f"{SOLTOS}?tipo=dia&data=2026-03-05").get_json()
    assert [i["id"] for i in listed] == [item["id"]]


def test_default_size_and_rotation(make_user):
    c = make_user("ana@exemplo.com")
    item = _criar(c).get_json()
    assert item["tamanho"] == "medio" and item["giro"] == 0


def test_each_page_type_has_its_own_anchor(make_user):
    c = make_user("ana@exemplo.com")
    _set_week_start(c, 1)  # semana começa na segunda
    _criar(c, tipo="mes", data="2026-03-17")
    _criar(c, tipo="ano", data="2026-08-02")

    assert [i["data"] for i in c.get(f"{SOLTOS}?tipo=mes&data=2026-03-01").get_json()] == ["2026-03-01"]
    assert [i["data"] for i in c.get(f"{SOLTOS}?tipo=ano&data=2026-12-31").get_json()] == ["2026-01-01"]
    assert c.get(f"{SOLTOS}?tipo=mes&data=2026-04-01").get_json() == []
    assert c.get(f"{SOLTOS}?tipo=dia&data=2026-03-17").get_json() == []


def test_week_sticker_follows_the_user_week_start_like_week_postits(make_user):
    c = make_user("ana@exemplo.com")
    # Domingo 2027-01-03: com semana de domingo pertence à semana de 04/01; com semana de segunda, à de 28/12.
    _set_week_start(c, 0)
    assert _criar(c, tipo="semana", data="2027-01-03").get_json()["data"] == "2027-01-04"
    _set_week_start(c, 1)
    assert _criar(c, tipo="semana", data="2027-01-03").get_json()["data"] == "2026-12-28"
    assert [i["data"] for i in c.get(f"{SOLTOS}?tipo=semana&data=2026-12-30").get_json()] == ["2026-12-28"]


def test_week_sticker_only_shows_on_its_own_week(make_user):
    c = make_user("ana@exemplo.com")
    _set_week_start(c, 1)
    _criar(c, tipo="semana", data="2026-12-30")  # semana da segunda 28/12
    assert c.get(f"{SOLTOS}?tipo=semana&data=2027-01-04").get_json() == []
    assert len(c.get(f"{SOLTOS}?tipo=semana&data=2027-01-03").get_json()) == 1


def test_limit_of_twenty_per_page_with_gentle_message(make_user):
    c = make_user("ana@exemplo.com")
    for _ in range(20):
        assert _criar(c).status_code == 201
    resp = _criar(c)
    assert resp.status_code == 409
    error = resp.get_json()["error"]
    assert error["code"] == "PAGE_STICKER_LIMIT_REACHED"
    assert "20" in error["message"]
    # Outra página tem o seu próprio limite.
    assert _criar(c, data="2026-03-06").status_code == 201


def test_patch_can_move_the_sticker_to_another_region(make_user):
    c = make_user("ana@exemplo.com")
    item = _criar(c, regiao="horas").get_json()
    resp = c.patch(f"{SOLTOS}/{item['id']}", json={"regiao": "semana-dia-2", "x": 0.4, "y": 0.6})
    assert resp.status_code == 200
    assert resp.get_json()["regiao"] == "semana-dia-2"
    assert c.patch(f"{SOLTOS}/{item['id']}", json={"regiao": "nao-existe"}).status_code == 400


def test_patch_moves_resizes_rotates_and_brings_to_front(make_user):
    c = make_user("ana@exemplo.com")
    first = _criar(c).get_json()
    _criar(c)
    resp = c.patch(f"{SOLTOS}/{first['id']}", json={"x": 0.1, "y": 0.9, "tamanho": "pequeno", "giro": 45, "ordem": 5})
    assert resp.status_code == 200
    body = resp.get_json()
    assert (body["x"], body["y"], body["tamanho"], body["giro"], body["ordem"]) == (0.1, 0.9, "pequeno", 45, 5)
    ordens = [i["ordem"] for i in c.get(f"{SOLTOS}?tipo=dia&data=2026-03-05").get_json()]
    assert ordens == sorted(ordens)


def test_list_is_ordered_back_to_front(make_user):
    c = make_user("ana@exemplo.com")
    a = _criar(c, emoji="🌻").get_json()
    b = _criar(c, emoji="🌙").get_json()
    c.patch(f"{SOLTOS}/{a['id']}", json={"ordem": 9})
    assert [i["id"] for i in c.get(f"{SOLTOS}?tipo=dia&data=2026-03-05").get_json()] == [b["id"], a["id"]]


def test_delete_removes_sticker(make_user):
    c = make_user("ana@exemplo.com")
    item = _criar(c).get_json()
    assert c.delete(f"{SOLTOS}/{item['id']}").status_code == 204
    assert c.get(f"{SOLTOS}?tipo=dia&data=2026-03-05").get_json() == []


def test_other_users_sticker_is_not_found_and_not_listed(make_user):
    ana = make_user("ana@exemplo.com")
    bia = make_user("bia@exemplo.com")
    item = _criar(ana).get_json()

    assert bia.get(f"{SOLTOS}?tipo=dia&data=2026-03-05").get_json() == []
    assert bia.patch(f"{SOLTOS}/{item['id']}", json={"x": 0.2}).status_code == 404
    assert bia.delete(f"{SOLTOS}/{item['id']}").status_code == 404
    assert len(ana.get(f"{SOLTOS}?tipo=dia&data=2026-03-05").get_json()) == 1


def test_invalid_emoji_and_html_are_refused(make_user):
    c = make_user("ana@exemplo.com")
    for emoji in ["abc", "<b>x</b>", "🌻🌻", "", "1", "🌻 oi"]:
        resp = _criar(c, emoji=emoji)
        assert resp.status_code == 400, emoji
        assert "emoji" in resp.get_json()["error"]["fields"]


def test_coordinates_must_be_finite_and_inside_the_region(make_user):
    c = make_user("ana@exemplo.com")
    assert _criar(c, x=1.2).status_code == 400
    assert _criar(c, y=-0.01).status_code == 400
    assert _criar(c, giro=181).status_code == 400
    assert _criar(c, regiao="meio").status_code == 400
    assert _criar(c, regiao="esquerda").status_code == 400  # região antiga, grossa demais
    assert _criar(c, tamanho="enorme").status_code == 400
    assert _criar(c, tipo="hora").status_code == 400
    assert _criar(c, extra="x").status_code == 400
    assert c.patch(f"{SOLTOS}/1", json={"x": None}).status_code == 400


def test_nan_and_infinity_are_refused(make_user):
    c = make_user("ana@exemplo.com")
    resp = c.post(SOLTOS, json=_corpo(x=float("nan")))
    assert resp.status_code == 400
    assert c.post(SOLTOS, json=_corpo(y=float("inf"))).status_code == 400


def test_list_validates_type_and_date(make_user):
    c = make_user("ana@exemplo.com")
    assert c.get(f"{SOLTOS}?tipo=hora&data=2026-03-05").status_code == 400
    assert c.get(f"{SOLTOS}?tipo=dia&data=05/03/2026").status_code == 400
    assert c.get(f"{SOLTOS}?tipo=dia").status_code == 400


def test_requires_login(app):
    from tests.conftest import ApiClient

    resp = ApiClient(app).get(f"{SOLTOS}?tipo=dia&data=2026-03-05")
    assert resp.status_code == 401


def test_deleting_the_user_removes_their_stickers(make_user, user_id_of, app):
    make_user("ana@exemplo.com")
    make_user("bia@exemplo.com")
    ana_id = user_id_of("ana@exemplo.com")
    bia_id = user_id_of("bia@exemplo.com")
    with app.app_context():
        for uid in (ana_id, bia_id):
            db.session.add(PageSticker(
                user_id=uid, page_type="dia", anchor=date(2026, 3, 5), region="horas",
                x=0.5, y=0.5, size="medio", rotation=0, z_order=0, emoji="🌻", created_at=utc_now(), updated_at=utc_now(),
            ))
        db.session.commit()
        db.session.execute(text("DELETE FROM users WHERE id = :uid"), {"uid": ana_id})
        db.session.commit()
        restantes = db.session.scalars(select(PageSticker.user_id)).all()
        assert restantes == [bia_id]


@pytest.fixture
def file_app(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "soltos.db").as_posix()
    monkeypatch.setattr(TestingConfig, "SQLALCHEMY_DATABASE_URI", url)
    application = create_app("testing")
    yield application
    with application.app_context():
        db.session.remove()
        db.engine.dispose()


def test_migration_upgrade_and_downgrade_keep_existing_data(file_app):
    with file_app.app_context():
        upgrade(directory=MIGRATIONS, revision=PREVIOUS)
        db.session.execute(text(
            "INSERT INTO users (id, email, password_hash, first_name, last_name, is_admin, "
            "session_version, week_start, created_at) VALUES "
            "(1, 'ana@exemplo.com', 'x', 'Ana', '', 0, 1, 0, '2026-01-01 00:00:00')"
        ))
        db.session.execute(text(
            "INSERT INTO notes (user_id, scope, date, text, color, position, stickers, created_at, updated_at) "
            "VALUES (1, 'day', '2026-03-05', 'antes', '#f2de9b', 0, '[]', '2026-01-01', '2026-01-01')"
        ))
        db.session.commit()
        db.session.remove()

        upgrade(directory=MIGRATIONS, revision=HEAD)
        db.session.remove()
        assert "page_stickers" in inspect(db.engine).get_table_names()
        colunas = {c["name"] for c in inspect(db.engine).get_columns("page_stickers")}
        assert {"page_type", "anchor", "region", "x", "y", "size", "rotation", "z_order", "emoji"} <= colunas
        assert db.session.execute(text("SELECT text FROM notes WHERE user_id = 1")).scalar_one() == "antes"
        db.session.remove()

        downgrade(directory=MIGRATIONS, revision=PREVIOUS)
        db.session.remove()
        assert "page_stickers" not in inspect(db.engine).get_table_names()
        assert db.session.execute(text("SELECT text FROM notes WHERE user_id = 1")).scalar_one() == "antes"
        db.session.remove()
