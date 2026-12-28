"""Previsão do tempo sem rede: cache, stale, 503, resposta malformada, isolamento e coordenadas recusadas."""

from datetime import timedelta

import pytest

from domain import clock
from integrations import open_meteo
from integrations.open_meteo import WeatherError
from services import weather_service

# Funções reais, guardadas antes de qualquer fixture trocar o módulo pelo fake.
REAL_FETCH_FORECAST = open_meteo.fetch_forecast
REAL_GET_JSON = open_meteo._get_json

CITIES = "/api/v1/weather/cities"
CITY = "/api/v1/weather/city"
FORECAST = "/api/v1/weather/forecast"
AUTH_ME = "/api/v1/auth/me"

SAO_PAULO = {"id": 3448439, "name": "São Paulo", "region": "São Paulo", "country": "Brasil",
             "lat": -23.5475, "lon": -46.63611, "timezone": "America/Sao_Paulo"}
DAYS = [{"date": "2026-12-28", "min": 21.7, "max": 33.8, "rain_probability": 94, "code": 95,
         "summary": "Trovoada"}]


class Upstream:
    """Simula a Open-Meteo: conta chamadas e pode falhar sob demanda."""

    def __init__(self):
        self.search_calls = []
        self.city_calls = []
        self.forecast_calls = []
        self.fail = False
        self.days = list(DAYS)

    def search(self, query):
        self.search_calls.append(query)
        if self.fail:
            raise WeatherError("fora do ar")
        return [dict(SAO_PAULO)]

    def get_city(self, city_id):
        self.city_calls.append(city_id)
        if self.fail:
            raise WeatherError("fora do ar")
        return dict(SAO_PAULO) if city_id == SAO_PAULO["id"] else None

    def forecast(self, lat, lon, tz):
        self.forecast_calls.append((lat, lon, tz))
        if self.fail:
            raise WeatherError("fora do ar")
        return list(self.days)


@pytest.fixture(autouse=True)
def upstream(monkeypatch):
    weather_service.reset_caches()
    fake = Upstream()
    monkeypatch.setattr(open_meteo, "search_cities", fake.search)
    monkeypatch.setattr(open_meteo, "get_city_by_id", fake.get_city)
    monkeypatch.setattr(open_meteo, "fetch_forecast", fake.forecast)
    yield fake
    weather_service.reset_caches()


@pytest.fixture
def clock_at(monkeypatch):
    """Relógio controlável para testar validade do cache."""
    state = {"now": clock.utc_now()}
    monkeypatch.setattr(clock, "utc_now", lambda: state["now"])

    def advance(delta):
        state["now"] = state["now"] + delta

    return advance


def _with_city(client):
    resp = client.put(CITY, json={"id": SAO_PAULO["id"]})
    assert resp.status_code == 200, resp.get_json()
    return client


# --- busca e escolha da cidade ----------------------------------------------------------


def test_search_returns_contract_shape_without_coordinates(make_user):
    c = make_user("ana@exemplo.com")

    items = c.get(f"{CITIES}?q=sao%20paulo").get_json()

    assert items == [{"id": SAO_PAULO["id"], "name": "São Paulo", "region": "São Paulo", "country": "Brasil"}]


def test_search_is_cached_for_24_hours(make_user, upstream, clock_at):
    c = make_user("ana@exemplo.com")
    c.get(f"{CITIES}?q=Sao%20Paulo")
    c.get(f"{CITIES}?q=sao%20paulo")
    assert len(upstream.search_calls) == 1

    clock_at(timedelta(hours=25))
    c.get(f"{CITIES}?q=Sao%20Paulo")
    assert len(upstream.search_calls) == 2


def test_search_query_length_is_validated(make_user):
    c = make_user("ana@exemplo.com")

    assert c.get(f"{CITIES}?q=a").status_code == 400
    assert c.get(f"{CITIES}?q=" + "a" * 61).status_code == 400


def test_search_is_limited_to_30_per_minute_per_user(make_user, app):
    from extensions import limiter

    # Com o limitador desligado no ambiente de teste, o init_app não cria o armazenamento:
    # liga na configuração antes de reiniciar os contadores.
    app.config["RATELIMIT_ENABLED"] = True
    limiter.init_app(app)
    c = make_user("ana@exemplo.com")
    limiter.enabled = True
    limiter.reset()
    try:
        codes = [c.get(f"{CITIES}?q=sao").status_code for _ in range(31)]
    finally:
        limiter.enabled = False
        limiter.reset()

    assert codes[:30] == [200] * 30
    assert codes[30] == 429


def test_choose_city_uses_server_lookup_by_id(make_user, upstream):
    c = make_user("ana@exemplo.com")

    resp = c.put(CITY, json={"id": SAO_PAULO["id"]})

    assert resp.status_code == 200
    assert resp.get_json()["city"] == {"name": "São Paulo", "region": "São Paulo", "country": "Brasil"}
    assert upstream.city_calls == [SAO_PAULO["id"]]


def test_client_coordinates_are_refused(make_user, upstream):
    c = make_user("ana@exemplo.com")

    resp = c.put(CITY, json={"id": SAO_PAULO["id"], "lat": -10.0, "lon": -40.0})

    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "VALIDATION_ERROR"
    assert upstream.city_calls == []


def test_unknown_city_id_is_404(make_user):
    c = make_user("ana@exemplo.com")

    resp = c.put(CITY, json={"id": 999})

    assert resp.status_code == 404


def test_clear_city_and_me_shows_city(make_user):
    c = _with_city(make_user("ana@exemplo.com"))
    assert c.get(AUTH_ME).get_json()["city"]["name"] == "São Paulo"

    assert c.delete(CITY).status_code == 204

    assert c.get(AUTH_ME).get_json()["city"] is None


# --- previsão ---------------------------------------------------------------------------


def test_forecast_without_city_is_200_with_null_city(make_user, upstream):
    c = make_user("ana@exemplo.com")

    resp = c.get(FORECAST)

    assert resp.status_code == 200
    assert resp.get_json() == {"city": None, "updated_at": None, "stale": False, "days": []}
    assert upstream.forecast_calls == []


def test_forecast_contract_and_coordinates_are_the_server_city(make_user, upstream):
    c = _with_city(make_user("ana@exemplo.com"))

    body = c.get(FORECAST).get_json()

    assert body["city"] == {"name": "São Paulo", "region": "São Paulo", "country": "Brasil"}
    assert body["stale"] is False
    assert body["updated_at"]
    assert body["days"] == DAYS
    assert upstream.forecast_calls == [(SAO_PAULO["lat"], SAO_PAULO["lon"], "America/Sao_Paulo")]


def test_forecast_is_cached_for_one_hour_and_shared_by_city(make_user, upstream, clock_at):
    ana = _with_city(make_user("ana@exemplo.com"))
    bia = _with_city(make_user("bia@exemplo.com"))

    ana.get(FORECAST)
    bia.get(FORECAST)
    assert len(upstream.forecast_calls) == 1  # mesma cidade: uma chamada só

    clock_at(timedelta(minutes=59))
    ana.get(FORECAST)
    assert len(upstream.forecast_calls) == 1

    clock_at(timedelta(minutes=2))
    assert ana.get(FORECAST).get_json()["stale"] is False
    assert len(upstream.forecast_calls) == 2


def test_failure_returns_last_value_as_stale_for_up_to_12_hours(make_user, upstream, clock_at):
    c = _with_city(make_user("ana@exemplo.com"))
    c.get(FORECAST)
    upstream.fail = True
    clock_at(timedelta(hours=3))

    body = c.get(FORECAST).get_json()

    assert body["stale"] is True
    assert body["days"] == [open_meteo.completar_dia(d) for d in DAYS]

    clock_at(timedelta(hours=10))  # 13 h desde a última busca bem-sucedida
    resp = c.get(FORECAST)
    assert resp.status_code == 503
    assert resp.get_json()["error"]["code"] == "WEATHER_UNAVAILABLE"


def test_failure_without_previous_value_is_503(make_user, upstream):
    c = _with_city(make_user("ana@exemplo.com"))
    upstream.fail = True

    resp = c.get(FORECAST)

    assert resp.status_code == 503
    assert resp.get_json()["error"]["code"] == "WEATHER_UNAVAILABLE"


def test_failure_does_not_break_the_rest_of_the_app(make_user, upstream):
    c = _with_city(make_user("ana@exemplo.com"))
    upstream.fail = True

    assert c.get(FORECAST).status_code == 503
    assert c.get(AUTH_ME).status_code == 200
    assert c.get("/api/v1/notes?from=2026-03-01&to=2026-03-31").status_code == 200


def test_weather_disabled_answers_503(make_user, app):
    c = _with_city(make_user("ana@exemplo.com"))
    app.config["WEATHER_ENABLED"] = False
    try:
        assert c.get(FORECAST).status_code == 503
        assert c.get(f"{CITIES}?q=sao").status_code == 503
    finally:
        app.config["WEATHER_ENABLED"] = True


def test_forecast_is_private_per_user(make_user):
    ana = _with_city(make_user("ana@exemplo.com"))
    bia = make_user("bia@exemplo.com")

    assert ana.get(FORECAST).get_json()["city"] is not None
    assert bia.get(FORECAST).get_json() == {"city": None, "updated_at": None, "stale": False, "days": []}


# --- resposta malformada (integração real, com o HTTP simulado) -------------------------


def test_malformed_forecast_response_is_rejected(monkeypatch):
    bad = [
        None,
        {"daily": {"time": ["2026-12-28"], "weather_code": [1, 2]}},  # listas de tamanhos diferentes
        {"daily": {"time": ["2026-12-28"], "weather_code": ["x"], "temperature_2m_max": [1],
                   "temperature_2m_min": [1], "precipitation_probability_max": [1]}},
        {"daily": {"time": ["2026-12-28"], "weather_code": [1], "temperature_2m_max": [999],
                   "temperature_2m_min": [1], "precipitation_probability_max": [1]}},  # fora da faixa
    ]
    for payload in bad:
        monkeypatch.setattr(open_meteo, "_get_json", lambda url, params, p=payload: p)
        with pytest.raises(WeatherError):
            REAL_FETCH_FORECAST(-23.55, -46.63, "America/Sao_Paulo")


def test_valid_forecast_parses_summary_and_nulls(monkeypatch):
    payload = {"daily": {"time": ["2026-12-28", "2026-12-29"], "weather_code": [80, None],
                         "temperature_2m_max": [30.04, None], "temperature_2m_min": [20, 21],
                         "precipitation_probability_max": [55.0, None]}}
    monkeypatch.setattr(open_meteo, "_get_json", lambda url, params: payload)

    days = REAL_FETCH_FORECAST(-23.5475, -46.636, None)

    assert days[0] == {"date": "2026-12-28", "min": 20.0, "max": 30.0, "rain_probability": 55,
                       "code": 80, "summary": "Pancadas de chuva fracas",
                       **{key: None for key in open_meteo.EXTRA_KEYS}}
    assert days[1]["summary"] == "Sem descrição" and days[1]["max"] is None


def test_extra_fields_are_optional_and_validated(monkeypatch):
    base = {"time": ["2026-12-28"], "weather_code": [1], "temperature_2m_max": [30],
            "temperature_2m_min": [20], "precipitation_probability_max": [10]}
    # campos novos presentes, com valores válidos
    full = {"daily": {**base, "apparent_temperature_max": [36.04], "relative_humidity_2m_min": [25],
                      "uv_index_max": [9.9], "sunrise": ["2026-12-28T05:20"], "sunset": [None]}}
    monkeypatch.setattr(open_meteo, "_get_json", lambda url, params: full)
    day = REAL_FETCH_FORECAST(-23.55, -46.63, "America/Sao_Paulo")[0]
    assert day["apparent_max"] == 36.0 and day["humidity_min"] == 25 and day["uv_max"] == 9.9
    assert day["sunrise"] == "2026-12-28T05:20" and day["sunset"] is None
    assert day["apparent_min"] is None and day["wind_gust_max"] is None

    # valor presente fora da faixa ou horário malformado derruba a previsão
    for bad in ({"relative_humidity_2m_min": [101]}, {"uv_index_max": [-1]}, {"sunset": ["18h55"]},
                {"uv_index_max": [1, 2]}):
        monkeypatch.setattr(open_meteo, "_get_json", lambda url, params, b=bad: {"daily": {**base, **b}})
        with pytest.raises(WeatherError):
            REAL_FETCH_FORECAST(-23.55, -46.63, "America/Sao_Paulo")


def test_cached_day_without_extra_fields_is_completed():
    antigo = {"date": "2026-12-28", "min": 20, "max": 30, "rain_probability": 5, "code": 1, "summary": "x"}
    completo = open_meteo.completar_dia(antigo)
    assert completo["uv_max"] is None and completo["sunset"] is None and completo["date"] == "2026-12-28"


def test_coordinates_sent_upstream_are_rounded_to_two_decimals(monkeypatch):
    seen = {}

    def fake(url, params):
        seen.update(params)
        return {"daily": {"time": ["2026-12-28"], "weather_code": [0], "temperature_2m_max": [1],
                          "temperature_2m_min": [0], "precipitation_probability_max": [0]}}

    monkeypatch.setattr(open_meteo, "_get_json", fake)
    REAL_FETCH_FORECAST(-23.547512345, -46.636111111, "America/Sao_Paulo")

    assert seen["latitude"] == "-23.55" and seen["longitude"] == "-46.64"


def test_upstream_only_accepts_https_fixed_urls():
    with pytest.raises(WeatherError):
        REAL_GET_JSON("http://api.open-meteo.com/v1/forecast", {})
