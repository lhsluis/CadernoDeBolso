"""API do caderno: validação, ocorrências, exceções, conclusão, busca e limites."""

from sqlalchemy import event, select

from extensions import db
from models import Activity, ActivityException

ACT = "/api/v1/activities"
CAT = "/api/v1/categories"
COLORS = "/api/v1/colors"
WIN = "from=2026-01-01&to=2026-12-31"


def new_activity(client, **overrides):
    body = {"title": "Consulta", "date": "2026-03-05"}
    body.update(overrides)
    return client.post(ACT, json=body)


def listing(client, start, end):
    resp = client.get(f"{ACT}?from={start}&to={end}")
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()


# --- validação ----------------------------------------------------------------


def test_create_validation_rules(make_user):
    c = make_user("ana@exemplo.com")
    bad_bodies = [
        {"title": "", "date": "2026-03-05"},  # título vazio
        {"title": "x" * 121, "date": "2026-03-05"},  # título longo
        {"title": "ok", "date": "05/03/2026"},  # formato de data
        {"title": "ok", "date": "2026-03-05", "end_date": "2026-03-04"},  # fim antes do início
        {"title": "ok", "date": "2026-03-05", "end_date": "2027-03-10"},  # mais de 366 dias
        {"title": "ok", "date": "2026-03-05", "end_time": "10:00"},  # fim sem início
        {"title": "ok", "date": "2026-03-05", "start_time": "10:00", "end_time": "09:00"},  # fim antes do início
        {"title": "ok", "date": "2026-03-05", "start_time": "25:00"},  # hora inválida
        {"title": "ok", "date": "2026-03-05", "color": "azul"},  # cor inválida
        {"title": "ok", "date": "2026-03-05", "note": "n" * 2001},  # nota longa
        {"title": "ok", "date": "2026-03-05", "end_date": "2026-03-06",
         "recurrence": {"freq": "daily"}},  # repetição com data final
        {"title": "ok", "date": "2026-03-05", "recurrence": {"freq": "monthly", "weekdays": [1]}},  # dia da semana fora do semanal
        {"title": "ok", "date": "2026-03-05", "recurrence": {"freq": "daily", "interval": 53}},  # intervalo
        {"title": "ok", "date": "2026-03-05", "recurrence": {"freq": "weekly", "weekdays": [7]}},  # weekday fora de 0-6
        {"title": "ok", "date": "2026-03-05", "recurrence": {"freq": "daily", "until": "2026-03-01"}},  # until antes
        {"title": "ok", "date": "2026-03-05", "category_id": 999},  # categoria inexistente
        {"title": "ok", "date": "2026-03-05", "campo_extra": 1},  # campo desconhecido
        {"title": "ok", "date": "2026-03-05", "position": "1"},  # tipo estrito
    ]
    for body in bad_bodies:
        resp = c.post(ACT, json=body)
        assert resp.status_code == 400, body
        assert resp.get_json()["error"]["code"] == "VALIDATION_ERROR", body


def test_valid_create_normalizes_color_and_defaults(make_user):
    c = make_user("ana@exemplo.com")

    resp = new_activity(c, color="#A9C5A0", start_time="09:00", end_time="10:30")

    assert resp.status_code == 201
    body = resp.get_json()
    assert body["color"] == "#a9c5a0"
    assert body["own_color"] == "#a9c5a0"
    assert body["recurrence"] is None
    assert body["occurrence_date"] is None
    assert body["done"] is False


def test_list_requires_valid_range(make_user):
    c = make_user("ana@exemplo.com")

    assert c.get(ACT).status_code == 400
    assert c.get(f"{ACT}?from=2026-02-01&to=2026-01-01").status_code == 400
    assert c.get(f"{ACT}?from=2026-01-01&to=2027-06-01").status_code == 400  # mais de 372 dias


def test_category_color_is_inherited_until_own_color(make_user):
    c = make_user("ana@exemplo.com")
    cat = c.post(CAT, json={"name": "Saúde", "color": "#f4c2c2"}).get_json()
    act = new_activity(c, category_id=cat["id"]).get_json()

    assert act["color"] == "#f4c2c2"
    assert act["own_color"] is None

    own = c.patch(f"{ACT}/{act['id']}", json={"color": "#b5d8eb"}).get_json()
    assert own["color"] == "#b5d8eb"
    assert own["own_color"] == "#b5d8eb"


# --- ocorrências ------------------------------------------------------------------


def test_monthly_on_31st_lists_short_months_clamped(make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, title="Pagar", date="2026-01-31", recurrence={"freq": "monthly"})

    items = listing(c, "2026-01-01", "2026-04-30")

    assert [i["date"] for i in items] == ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]
    assert [i["occurrence_date"] for i in items] == ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]


def test_weekly_interval_two_several_weekdays_and_until_inclusive(make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, title="Academia", date="2026-01-05",
                 recurrence={"freq": "weekly", "interval": 2, "weekdays": [1, 3, 5], "until": "2026-02-04"})

    dates = [i["date"] for i in listing(c, "2026-01-01", "2026-03-01")]

    assert dates == ["2026-01-05", "2026-01-07", "2026-01-09", "2026-01-19", "2026-01-21", "2026-01-23",
                     "2026-02-02", "2026-02-04"]


def test_listing_order_no_time_first_then_start_time_then_position(make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, title="B tarde", date="2026-05-10", start_time="15:00")
    new_activity(c, title="A manhã", date="2026-05-10", start_time="08:00")
    new_activity(c, title="Sem hora", date="2026-05-10")

    titles = [i["title"] for i in listing(c, "2026-05-10", "2026-05-10")]

    assert titles == ["Sem hora", "A manhã", "B tarde"]


def test_multi_day_activity_started_before_window_is_listed(make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, title="Viagem", date="2026-03-28", end_date="2026-04-03")

    items = listing(c, "2026-04-01", "2026-04-10")

    assert len(items) == 1
    assert items[0]["date"] == "2026-03-28"
    assert items[0]["end_date"] == "2026-04-03"
    assert items[0]["occurrence_date"] is None


def test_exception_moved_into_window_appears_and_moved_out_disappears(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, title="Dentista", date="2026-01-05", recurrence={"freq": "monthly"}).get_json()

    # a ocorrência de março (dia 5) vai para 20 de abril: some de março e aparece em abril
    moved = c.patch(f"{ACT}/{act['id']}/occurrences/2026-03-05", json={"date": "2026-04-20"})
    assert moved.status_code == 200
    assert moved.get_json()["occurrence_date"] == "2026-03-05"

    march = [i["occurrence_date"] for i in listing(c, "2026-03-01", "2026-03-31")]
    april = listing(c, "2026-04-01", "2026-04-30")
    assert "2026-03-05" not in march
    moved_item = next(i for i in april if i["occurrence_date"] == "2026-03-05")
    assert moved_item["date"] == "2026-04-20"
    assert [i["date"] for i in april].count("2026-04-05") == 1  # a de abril original continua

    # e cancelar a de abril: some; a de março continua fora
    c.delete(f"{ACT}/{act['id']}/occurrences/2026-04-05")
    assert "2026-04-05" not in [i["occurrence_date"] for i in listing(c, "2026-04-01", "2026-04-30")]


def test_exception_moved_out_of_window_disappears_from_it(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, title="Revisão", date="2026-06-10", recurrence={"freq": "monthly"}).get_json()
    c.patch(f"{ACT}/{act['id']}/occurrences/2026-06-10", json={"date": "2026-07-02"})

    june = [i["occurrence_date"] for i in listing(c, "2026-06-01", "2026-06-30")]
    july = [i["date"] for i in listing(c, "2026-07-01", "2026-07-31")]

    assert "2026-06-10" not in june
    assert "2026-07-02" in july


def test_occurrence_patch_404_when_not_an_occurrence(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, date="2026-01-05", recurrence={"freq": "weekly", "weekdays": [1]}).get_json()

    assert c.patch(f"{ACT}/{act['id']}/occurrences/2026-01-06", json={"title": "x"}).status_code == 404
    assert c.delete(f"{ACT}/{act['id']}/occurrences/2026-01-06").status_code == 404
    single = new_activity(c, date="2026-01-05").get_json()
    assert c.patch(f"{ACT}/{single['id']}/occurrences/2026-01-05", json={"title": "x"}).status_code == 404


def test_occurrence_patch_overrides_only_that_day_and_null_inherits(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, title="Treino", date="2026-01-01", start_time="07:00",
                       recurrence={"freq": "daily"}).get_json()

    resp = c.patch(f"{ACT}/{act['id']}/occurrences/2026-01-02",
                   json={"title": "Treino leve", "start_time": "08:00", "color": "#ffd6a5"})
    assert resp.status_code == 200
    assert resp.get_json()["color"] == "#ffd6a5"

    items = {i["occurrence_date"]: i for i in listing(c, "2026-01-01", "2026-01-03")}
    assert items["2026-01-02"]["title"] == "Treino leve"
    assert items["2026-01-02"]["start_time"] == "08:00"
    assert items["2026-01-01"]["title"] == "Treino"
    assert items["2026-01-03"]["start_time"] == "07:00"

    c.patch(f"{ACT}/{act['id']}/occurrences/2026-01-02", json={"start_time": None})
    back = {i["occurrence_date"]: i for i in listing(c, "2026-01-02", "2026-01-02")}
    assert back["2026-01-02"]["start_time"] == "07:00"


def test_occurrence_cancel_removes_only_that_one(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, date="2026-01-01", recurrence={"freq": "daily"}).get_json()

    assert c.delete(f"{ACT}/{act['id']}/occurrences/2026-01-02").status_code == 204

    dates = [i["occurrence_date"] for i in listing(c, "2026-01-01", "2026-01-03")]
    assert dates == ["2026-01-01", "2026-01-03"]


def test_done_on_one_occurrence_does_not_complete_others(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, date="2026-01-01", recurrence={"freq": "daily"}).get_json()

    assert c.put(f"{ACT}/{act['id']}/done", json={"done": True, "occurrence_date": "2026-01-02"}).status_code == 204
    assert c.put(f"{ACT}/{act['id']}/done", json={"done": True, "occurrence_date": "2026-01-02"}).status_code == 204  # idempotente

    done = {i["occurrence_date"]: i["done"] for i in listing(c, "2026-01-01", "2026-01-03")}
    assert done == {"2026-01-01": False, "2026-01-02": True, "2026-01-03": False}

    c.put(f"{ACT}/{act['id']}/done", json={"done": False, "occurrence_date": "2026-01-02"})
    assert all(not i["done"] for i in listing(c, "2026-01-01", "2026-01-03"))


def test_done_requires_occurrence_date_for_series(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, date="2026-01-01", recurrence={"freq": "daily"}).get_json()

    resp = c.put(f"{ACT}/{act['id']}/done", json={"done": True})

    assert resp.status_code == 400
    assert "occurrence_date" in resp.get_json()["error"]["fields"]


def test_done_non_repeating_item(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, date="2026-02-01").get_json()

    c.put(f"{ACT}/{act['id']}/done", json={"done": True})

    assert c.get(f"{ACT}/{act['id']}").get_json()["done"] is True


def test_patch_date_or_recurrence_prunes_exceptions_that_no_longer_match(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, date="2026-01-05", recurrence={"freq": "weekly", "weekdays": [1, 3]}).get_json()
    c.delete(f"{ACT}/{act['id']}/occurrences/2026-01-07")  # quarta, cancelada
    c.put(f"{ACT}/{act['id']}/done", json={"done": True, "occurrence_date": "2026-01-12"})  # segunda

    c.patch(f"{ACT}/{act['id']}", json={"recurrence": {"freq": "weekly", "weekdays": [1]}})

    with c.client.application.app_context():
        remaining = db.session.scalars(
            select(ActivityException.occurrence_date).where(ActivityException.activity_id == act["id"])
        ).all()
    assert [d.isoformat() for d in remaining] == ["2026-01-12"]  # a cancelada (quarta) saiu


def test_long_daily_series_from_twenty_years_ago_answers_fast(make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, title="Rotina", date="2006-01-01", recurrence={"freq": "daily"})

    items = listing(c, "2026-06-01", "2026-06-30")

    assert len(items) == 30
    assert items[0]["date"] == "2026-06-01"


# --- consultas constantes ---------------------------------------------------------------


def _count_queries(app, client, url):
    statements = []

    def _listen(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    with app.app_context():
        engine = db.engine
        event.listen(engine, "before_cursor_execute", _listen)
        try:
            resp = client.get(url)
        finally:
            event.remove(engine, "before_cursor_execute", _listen)
    assert resp.status_code == 200
    return len(statements)


def test_list_query_count_is_constant(app, make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, date="2026-01-01", recurrence={"freq": "daily"})
    small = _count_queries(app, c.client, f"{ACT}?from=2026-02-01&to=2026-02-28")

    for n in range(30):
        act = new_activity(c, title=f"Extra {n}", date="2026-01-01", recurrence={"freq": "daily"}).get_json()
        c.delete(f"{ACT}/{act['id']}/occurrences/2026-02-0{(n % 9) + 1}")
    new_activity(c, title="Intervalo", date="2026-02-10", end_date="2026-02-12")
    big = _count_queries(app, c.client, f"{ACT}?from=2026-02-01&to=2026-02-28")

    assert small == big


# --- busca ----------------------------------------------------------------------------


def test_search_ignores_accents_and_case_and_escapes_wildcards(make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, title="Consulta MÉDICA", date="2026-02-01", note="levar exames")
    new_activity(c, title="Compras 100% orgânicas", date="2026-02-02")
    new_activity(c, title="Pagar_conta", date="2026-02-03")

    assert [a["title"] for a in c.get(f"{ACT}/search?q=medica").get_json()] == ["Consulta MÉDICA"]
    assert [a["title"] for a in c.get(f"{ACT}/search?q=EXAMES").get_json()] == ["Consulta MÉDICA"]
    assert [a["title"] for a in c.get(f"{ACT}/search?q=100%25").get_json()] == ["Compras 100% orgânicas"]
    assert [a["title"] for a in c.get(f"{ACT}/search?q=r_c").get_json()] == ["Pagar_conta"]
    assert c.get(f"{ACT}/search?q=x").status_code == 400
    assert c.get(f"{ACT}/search?q=" + "a" * 61).status_code == 400


def test_search_returns_activities_not_occurrences(make_user):
    c = make_user("ana@exemplo.com")
    new_activity(c, title="Academia", date="2026-01-01", recurrence={"freq": "daily"})

    found = c.get(f"{ACT}/search?q=academia").get_json()

    assert len(found) == 1
    assert found[0]["occurrence_date"] is None


# --- categorias, notas e cores ------------------------------------------------------------


def test_category_rules(make_user):
    c = make_user("ana@exemplo.com")
    first = c.post(CAT, json={"name": "Saúde", "color": "#F4C2C2"})
    assert first.status_code == 201
    assert first.get_json()["color"] == "#f4c2c2"

    assert c.post(CAT, json={"name": "SAÚDE", "color": "#ffffff"}).status_code == 409  # sem caixa e sem acento
    assert c.post(CAT, json={"name": "x" * 41, "color": "#ffffff"}).status_code == 400
    assert c.post(CAT, json={"name": "Lazer", "color": "azul"}).status_code == 400

    lazer = c.post(CAT, json={"name": "Lazer", "color": "#b5d8eb"}).get_json()
    assert c.patch(f"{CAT}/{lazer['id']}", json={"name": "saude"}).status_code == 409
    assert c.patch(f"{CAT}/{lazer['id']}", json={"color": "#c7b8ea"}).get_json()["color"] == "#c7b8ea"
    assert [x["name"] for x in c.get(CAT).get_json()] == ["Saúde", "Lazer"]


def test_category_limit_40(make_user, monkeypatch):
    import services.category_service as cs

    monkeypatch.setattr(cs, "MAX_CATEGORIES", 2)
    c = make_user("ana@exemplo.com")
    c.post(CAT, json={"name": "Um", "color": "#111111"})
    c.post(CAT, json={"name": "Dois", "color": "#222222"})

    resp = c.post(CAT, json={"name": "Três", "color": "#333333"})

    assert resp.status_code == 409
    assert resp.get_json()["error"]["code"] == "CATEGORY_LIMIT_REACHED"


def test_deleting_category_clears_activity_link(make_user):
    c = make_user("ana@exemplo.com")
    cat = c.post(CAT, json={"name": "Trabalho", "color": "#c7b8ea"}).get_json()
    act = new_activity(c, category_id=cat["id"]).get_json()

    assert c.delete(f"{CAT}/{cat['id']}").status_code == 204

    after = c.get(f"{ACT}/{act['id']}").get_json()
    assert after["category_id"] is None
    assert after["color"] == "#a9c5a0"


def test_colors_are_idempotent_and_limited(make_user, monkeypatch):
    import services.color_service as cols

    c = make_user("ana@exemplo.com")
    c.post(COLORS, json={"color": "#A9C5A0"})
    resp = c.post(COLORS, json={"color": "#a9c5a0"})
    assert resp.get_json() == {"colors": ["#a9c5a0"]}

    assert c.post(COLORS, json={"color": "rosa"}).status_code == 400
    assert c.delete(f"{COLORS}/a9c5a0").status_code == 204
    assert c.delete(f"{COLORS}/a9c5a0").status_code == 204
    assert c.get(COLORS).get_json() == {"colors": []}

    monkeypatch.setattr(cols, "MAX_COLORS", 1)
    c.post(COLORS, json={"color": "#111111"})
    assert c.post(COLORS, json={"color": "#222222"}).status_code == 409


def test_activity_limit_20000_per_user(make_user, monkeypatch):
    import services.activity_service as svc

    monkeypatch.setattr(svc, "MAX_ACTIVITIES_PER_USER", 1)
    c = make_user("ana@exemplo.com")
    assert new_activity(c).status_code == 201

    resp = new_activity(c)

    assert resp.status_code == 409
    assert resp.get_json()["error"]["code"] == "ACTIVITY_LIMIT_REACHED"


def test_writes_are_rate_limited_per_user(make_user, app):
    from extensions import limiter

    # Com o limitador desligado no ambiente de teste, o init_app não cria o armazenamento:
    # liga na configuração antes de reiniciar os contadores.
    app.config["RATELIMIT_ENABLED"] = True
    limiter.init_app(app)
    c = make_user("ana@exemplo.com")
    limiter.enabled = True
    limiter.reset()
    try:
        codes = [c.post(COLORS, json={"color": "#111111"}).status_code for _ in range(121)]
    finally:
        limiter.enabled = False
        limiter.reset()

    assert codes[:120] == [201] * 120
    assert codes[120] == 429


# --- correções: exceções fora do intervalo da série, par de horários e original ---------


def test_occurrence_moved_after_until_shows_in_window_of_new_date(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, title="Mensal", date="2026-01-15",
                       recurrence={"freq": "monthly", "until": "2026-06-30"}).get_json()
    c.patch(f"{ACT}/{act['id']}/occurrences/2026-06-15", json={"date": "2026-07-02"})

    july = listing(c, "2026-07-01", "2026-07-31")

    assert [(i["date"], i["occurrence_date"]) for i in july] == [("2026-07-02", "2026-06-15")]


def test_occurrence_moved_before_series_start_shows_in_window_of_new_date(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, title="Mensal", date="2026-03-10", recurrence={"freq": "monthly"}).get_json()
    c.patch(f"{ACT}/{act['id']}/occurrences/2026-03-10", json={"date": "2026-02-20"})

    february = listing(c, "2026-02-01", "2026-02-28")

    assert [(i["date"], i["occurrence_date"]) for i in february] == [("2026-02-20", "2026-03-10")]


def test_original_period_does_not_show_occurrence_moved_away(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, title="Mensal", date="2026-03-10", recurrence={"freq": "monthly"}).get_json()
    c.patch(f"{ACT}/{act['id']}/occurrences/2026-03-10", json={"date": "2026-02-20"})

    march = [i["occurrence_date"] for i in listing(c, "2026-03-01", "2026-03-31")]
    march_and_feb = listing(c, "2026-02-01", "2026-03-31")

    assert "2026-03-10" not in march
    assert [i["date"] for i in march_and_feb].count("2026-02-20") == 1  # sem duplicar


def test_series_time_change_never_leaves_end_before_start_in_read(make_user):
    c = make_user("ana@exemplo.com")
    act = new_activity(c, title="Aula", date="2026-01-01", start_time="09:00",
                       recurrence={"freq": "daily"}).get_json()
    c.patch(f"{ACT}/{act['id']}/occurrences/2026-01-02", json={"end_time": "09:30"})

    c.patch(f"{ACT}/{act['id']}", json={"start_time": "10:00"})

    item = next(i for i in listing(c, "2026-01-02", "2026-01-02") if i["occurrence_date"] == "2026-01-02")
    assert item["start_time"] == "10:00"
    assert item["end_time"] is None  # 09:30 não pode ficar depois de 10:00
