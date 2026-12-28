"""Post-its: isolamento, normalização da semana nas duas preferências e na virada do ano, limite de 12."""

from sqlalchemy import select

from extensions import db
from models import Note

NOTES = "/api/v1/notes"
AUTH_ME = "/api/v1/auth/me"


def _week(client, date_str, text="semana", **extra):
    body = {"scope": "week", "date": date_str, "text": text}
    body.update(extra)
    return client.post(NOTES, json=body)


def _set_week_start(client, value):
    assert client.patch(AUTH_ME, json={"week_start": value}).status_code == 200


def test_week_note_is_normalized_to_monday_in_both_preferences(make_user):
    c = make_user("ana@exemplo.com")
    # domingo 2027-01-03: com semana de domingo, pertence à semana da segunda seguinte (04/01);
    # com semana de segunda, pertence à semana da segunda anterior (28/12/2026).
    _set_week_start(c, 0)
    assert _week(c, "2027-01-03").get_json()["date"] == "2027-01-04"
    _set_week_start(c, 1)
    assert _week(c, "2027-01-03").get_json()["date"] == "2026-12-28"


def test_week_note_normalization_across_year_end(make_user):
    c = make_user("ana@exemplo.com")
    _set_week_start(c, 0)
    assert _week(c, "2026-12-31").get_json()["date"] == "2026-12-28"  # quinta; semana dom 27 a sáb 2 jan
    assert _week(c, "2027-01-02").get_json()["date"] == "2026-12-28"  # sábado da mesma semana
    assert _week(c, "2027-01-03").get_json()["date"] == "2027-01-04"


def test_week_note_is_listed_when_its_week_touches_the_range(make_user):
    c = make_user("ana@exemplo.com")
    _set_week_start(c, 1)
    _week(c, "2027-01-03", text="fim de semana")  # semana 28/12 a 03/01 (segunda)

    touching = c.get(f"{NOTES}?from=2027-01-03&to=2027-01-03").get_json()
    outside = c.get(f"{NOTES}?from=2027-01-04&to=2027-01-10").get_json()

    assert [n["text"] for n in touching] == ["fim de semana"]
    assert outside == []


def test_day_and_week_items_share_one_listing_with_the_contract_shape(make_user):
    c = make_user("ana@exemplo.com")
    _set_week_start(c, 1)
    created = c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "reunião", "color": "#B5D8EB"})

    assert created.status_code == 201
    item = created.get_json()
    assert set(item) == {"id", "scope", "date", "text", "color", "position", "stickers"}
    assert item["color"] == "#b5d8eb"
    assert c.get(f"{NOTES}?from=2026-03-01&to=2026-03-31").get_json()[0]["id"] == item["id"]


def test_limit_of_twelve_per_day_and_per_normalized_week(make_user):
    c = make_user("ana@exemplo.com")
    _set_week_start(c, 1)
    for i in range(12):
        assert c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": f"n{i}"}).status_code == 201
    assert c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "13"}).status_code == 409

    # mesma semana (segunda 2026-03-02 a domingo 03-08): também limitada a 12
    for i in range(12):
        assert _week(c, "2026-03-05", text=f"w{i}").status_code == 201
    refused = _week(c, "2026-03-08", text="13")
    assert refused.status_code == 409
    assert refused.get_json()["error"]["code"] == "NOTE_LIMIT_REACHED"


def test_patch_moving_into_full_bucket_is_refused(make_user):
    c = make_user("ana@exemplo.com")
    for i in range(12):
        c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": f"n{i}"})
    loose = c.post(NOTES, json={"scope": "day", "date": "2026-03-06", "text": "solta"}).get_json()

    resp = c.patch(f"{NOTES}/{loose['id']}", json={"date": "2026-03-05"})

    assert resp.status_code == 409


def test_text_length_and_color_validation(make_user):
    c = make_user("ana@exemplo.com")

    assert c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "   "}).status_code == 400
    assert c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "x" * 1001}).status_code == 400
    assert c.post(NOTES, json={"scope": "mes", "date": "2026-03-05", "text": "x"}).status_code == 400
    assert c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "x", "color": "rosa"}).status_code == 400


def test_patch_updates_text_color_position_and_normalizes_week_date(make_user):
    c = make_user("ana@exemplo.com")
    _set_week_start(c, 1)
    note = _week(c, "2026-03-05").get_json()

    resp = c.patch(f"{NOTES}/{note['id']}", json={"text": "nova", "color": "#C7B8EA", "position": 3, "date": "2026-03-11"})

    body = resp.get_json()
    assert body["text"] == "nova"
    assert body["color"] == "#c7b8ea"
    assert body["position"] == 3
    assert body["date"] == "2026-03-09"  # quarta 11/03 pertence à semana da segunda 09/03


def test_notes_are_isolated_between_users(make_user):
    a = make_user("ana@exemplo.com")
    b = make_user("bia@exemplo.com")
    mine = a.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "segredo"}).get_json()

    assert b.get(f"{NOTES}?from=2026-03-01&to=2026-03-31").get_json() == []
    assert b.patch(f"{NOTES}/{mine['id']}", json={"text": "invadido"}).status_code == 404
    assert b.delete(f"{NOTES}/{mine['id']}").status_code == 404
    assert a.get(f"{NOTES}?from=2026-03-01&to=2026-03-31").get_json()[0]["text"] == "segredo"
    with a.client.application.app_context():
        assert db.session.scalar(select(Note.text).where(Note.id == mine["id"])) == "segredo"


def test_delete_note(make_user):
    c = make_user("ana@exemplo.com")
    note = c.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "apagar"}).get_json()

    assert c.delete(f"{NOTES}/{note['id']}").status_code == 204
    assert c.get(f"{NOTES}?from=2026-03-01&to=2026-03-31").get_json() == []
