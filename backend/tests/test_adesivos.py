"""Adesivos de emoji: validação de um emoji, atividades (série e ocorrência), post-its com posições e migração."""

import pytest

from domain.emoji import is_single_emoji
from extensions import db

ACT = "/api/v1/activities"
NOTES = "/api/v1/notes"


@pytest.mark.parametrize("value", ["😀", "❤️", "👍🏽", "👨‍👩‍👧", "🇧🇷", "1️⃣", "🏳️‍🌈", "🧑‍💻", "☕"])
def test_accepts_one_emoji_as_one_grapheme(value):
    assert is_single_emoji(value)


@pytest.mark.parametrize("value", ["", "a", "1", "ab", "😀😀", "oi 😀", "<b>x</b>", "🇧", "🇧🇷🇺🇸", "👍" * 20, "<3"])
def test_refuses_text_html_and_sequences(value):
    assert not is_single_emoji(value)


def test_activity_sticker_create_update_and_clear(make_user):
    c = make_user("ana@exemplo.com")
    created = c.post(ACT, json={"title": "Dentista", "date": "2027-03-10", "sticker": "🦷"})
    assert created.status_code == 201, created.get_json()
    assert created.get_json()["sticker"] == "🦷"
    act_id = created.get_json()["id"]
    assert c.patch(f"{ACT}/{act_id}", json={"sticker": "🪥"}).get_json()["sticker"] == "🪥"
    assert c.patch(f"{ACT}/{act_id}", json={"sticker": None}).get_json()["sticker"] is None


@pytest.mark.parametrize("bad", ["texto", "<img src=x>", "😀😀", "1", ""])
def test_activity_sticker_refused_with_validation_error(make_user, bad):
    c = make_user("ana@exemplo.com")
    resp = c.post(ACT, json={"title": "X", "date": "2027-03-10", "sticker": bad})
    assert resp.status_code == 400
    assert "sticker" in resp.get_json()["error"]["fields"]


def test_occurrence_sticker_overrides_series_and_null_inherits(make_user):
    c = make_user("ana@exemplo.com")
    series = c.post(ACT, json={
        "title": "Academia", "date": "2027-03-01", "sticker": "💪",
        "recurrence": {"freq": "weekly", "interval": 1, "weekdays": [], "until": None},
    }).get_json()
    occ = "2027-03-08"
    resp = c.patch(f"{ACT}/{series['id']}/occurrences/{occ}", json={"sticker": "🏃"})
    assert resp.get_json()["sticker"] == "🏃"
    listed = c.get(f"/api/v1/activities?from=2027-03-08&to=2027-03-08").get_json()
    assert [i["sticker"] for i in listed] == ["🏃"]
    back = c.patch(f"{ACT}/{series['id']}/occurrences/{occ}", json={"sticker": None}).get_json()
    assert back["sticker"] == "💪"


def test_sticker_removal_from_series_keeps_done_state_check_valid(make_user):
    c = make_user("ana@exemplo.com")
    series = c.post(ACT, json={
        "title": "Ler", "date": "2027-03-01", "sticker": "📚",
        "recurrence": {"freq": "daily", "interval": 1, "weekdays": [], "until": None},
    }).get_json()
    c.put(f"{ACT}/{series['id']}/done", json={"done": True, "occurrence_date": "2027-03-02"})
    c.put(f"{ACT}/{series['id']}/done", json={"done": False, "occurrence_date": "2027-03-02"})
    listed = c.get("/api/v1/activities?from=2027-03-02&to=2027-03-02").get_json()
    assert listed[0]["sticker"] == "📚"


def test_note_stickers_are_saved_listed_and_limited(make_user):
    c = make_user("ana@exemplo.com")
    stickers = [{"emoji": "⭐", "x": 0.1, "y": 0.2}, {"emoji": "🌧️", "x": 0.9, "y": 0.0}]
    created = c.post(NOTES, json={"scope": "day", "date": "2027-03-10", "text": "Sol 😀 e chuva", "stickers": stickers})
    assert created.status_code == 201, created.get_json()
    note = created.get_json()
    assert note["stickers"] == stickers
    assert note["text"] == "Sol 😀 e chuva"

    four = [{"emoji": "⭐", "x": 0.1, "y": 0.1}] * 4
    assert c.patch(f"{NOTES}/{note['id']}", json={"stickers": four}).status_code == 400
    bad_pos = [{"emoji": "⭐", "x": 1.5, "y": 0.1}]
    assert c.patch(f"{NOTES}/{note['id']}", json={"stickers": bad_pos}).status_code == 400
    nan_pos = [{"emoji": "⭐", "x": float("nan"), "y": 0.1}]
    assert c.patch(f"{NOTES}/{note['id']}", json={"stickers": nan_pos}).status_code == 400
    bad_emoji = [{"emoji": "<script>", "x": 0.1, "y": 0.1}]
    assert c.patch(f"{NOTES}/{note['id']}", json={"stickers": bad_emoji}).status_code == 400

    moved = c.patch(f"{NOTES}/{note['id']}", json={"stickers": [{"emoji": "🎉", "x": 0.5, "y": 0.5}]})
    assert moved.get_json()["stickers"] == [{"emoji": "🎉", "x": 0.5, "y": 0.5}]
    listed = c.get("/api/v1/notes?from=2027-03-10&to=2027-03-10").get_json()
    assert listed[0]["stickers"] == [{"emoji": "🎉", "x": 0.5, "y": 0.5}]


def test_note_text_counts_codepoints_like_frontend(make_user):
    c = make_user("ana@exemplo.com")
    # 1000 caracteres (code points) com emoji composto: a família conta como 5 code points
    texto_ok = "👨‍👩‍👧" * 200  # 200 * 5 = 1000 code points
    assert c.post(NOTES, json={"scope": "day", "date": "2027-03-10", "text": texto_ok}).status_code == 201
    assert c.post(NOTES, json={"scope": "day", "date": "2027-03-10", "text": texto_ok + "a"}).status_code == 400


def test_stickers_are_isolated_per_user(make_user):
    ana = make_user("ana@exemplo.com")
    bia = make_user("bia@exemplo.com")
    note = ana.post(NOTES, json={"scope": "day", "date": "2027-03-10", "text": "x",
                                 "stickers": [{"emoji": "⭐", "x": 0, "y": 0}]}).get_json()
    assert bia.patch(f"{NOTES}/{note['id']}", json={"stickers": []}).status_code == 404
    assert bia.get("/api/v1/notes?from=2027-03-10&to=2027-03-10").get_json() == []
