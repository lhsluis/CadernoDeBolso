"""Isolamento entre dois usuários: nenhuma rota do caderno vaza nem altera dados de outro."""

ACT = "/api/v1/activities"
CAT = "/api/v1/categories"
NOTES = "/api/v1/notes"
COLORS = "/api/v1/colors"


def test_user_b_cannot_touch_user_a_data_on_any_route(make_user):
    a = make_user("ana@exemplo.com")
    b = make_user("bia@exemplo.com")
    cat = a.post(CAT, json={"name": "Privada", "color": "#111111"}).get_json()
    series = a.post(ACT, json={"title": "Dela", "date": "2026-03-05", "recurrence": {"freq": "daily"},
                               "category_id": cat["id"]}).get_json()
    single = a.post(ACT, json={"title": "Dela única", "date": "2026-03-05"}).get_json()
    a.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "segredo"})
    a.post(COLORS, json={"color": "#222222"})
    sid, uid = series["id"], single["id"]

    # leitura: nada de A aparece para B
    assert b.get(f"{ACT}?from=2026-01-01&to=2026-12-31").get_json() == []
    assert b.get(f"{ACT}/search?q=dela").get_json() == []
    assert b.get(CAT).get_json() == []
    assert b.get(f"{NOTES}?from=2026-03-01&to=2026-03-31").get_json() == []
    assert b.get(COLORS).get_json() == {"colors": []}

    # item de A por id: 404 em todas as rotas
    assert b.get(f"{ACT}/{sid}").status_code == 404
    assert b.patch(f"{ACT}/{sid}", json={"title": "X"}).status_code == 404
    assert b.delete(f"{ACT}/{sid}").status_code == 404
    assert b.patch(f"{ACT}/{sid}/occurrences/2026-03-05", json={"title": "X"}).status_code == 404
    assert b.delete(f"{ACT}/{sid}/occurrences/2026-03-05").status_code == 404
    assert b.put(f"{ACT}/{sid}/done", json={"done": True, "occurrence_date": "2026-03-05"}).status_code == 404
    assert b.put(f"{ACT}/{uid}/done", json={"done": True}).status_code == 404
    assert b.patch(f"{ACT}/{uid}", json={"title": "X"}).status_code == 404
    assert b.delete(f"{ACT}/{uid}").status_code == 404

    # categoria de A: 404 em PATCH/DELETE e recusada ao usar em atividade de B
    assert b.patch(f"{CAT}/{cat['id']}", json={"name": "Roubada"}).status_code == 404
    assert b.delete(f"{CAT}/{cat['id']}").status_code == 404
    refused = b.post(ACT, json={"title": "Usa categoria alheia", "date": "2026-03-05", "category_id": cat["id"]})
    assert refused.status_code == 400
    assert "category_id" in refused.get_json()["error"]["fields"]
    assert b.patch(f"{ACT}/{uid}", json={"category_id": cat["id"]}).status_code == 404

    # os dados de A continuam intactos
    a_view = a.get(f"{ACT}/{sid}").get_json()
    assert a_view["title"] == "Dela"
    assert a_view["category_id"] == cat["id"]
    assert a.get(CAT).get_json()[0]["name"] == "Privada"
    assert a.get(f"{NOTES}?from=2026-03-01&to=2026-03-31").get_json()[0]["text"] == "segredo"
    assert a.get(COLORS).get_json() == {"colors": ["#222222"]}
    assert a.get(f"{ACT}/{uid}").get_json()["title"] == "Dela única"


def test_day_notes_and_colors_are_per_user(make_user):
    a = make_user("ana@exemplo.com")
    b = make_user("bia@exemplo.com")
    a.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "da ana"})
    b.post(NOTES, json={"scope": "day", "date": "2026-03-05", "text": "da bia"})
    a.post(COLORS, json={"color": "#333333"})

    got = b.get(f"{NOTES}?from=2026-03-05&to=2026-03-05").get_json()
    assert [n["text"] for n in got] == ["da bia"]
    b.delete(f"{COLORS}/333333")  # apagar a cor de B não mexe na de A
    assert a.get(COLORS).get_json() == {"colors": ["#333333"]}


def test_same_category_name_is_allowed_for_different_users(make_user):
    a = make_user("ana@exemplo.com")
    b = make_user("bia@exemplo.com")

    assert a.post(CAT, json={"name": "Saúde", "color": "#111111"}).status_code == 201
    assert b.post(CAT, json={"name": "saude", "color": "#111111"}).status_code == 201
