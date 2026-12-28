"""Cliente da Open-Meteo (sem chave). Dados do tempo por Open-Meteo.com.

Garantias:
- Só URLs https fixas (abaixo). Nenhuma URL vem do cliente.
- Timeout de 5 s em toda chamada, sem seguir redirecionamento, resposta com limite de tamanho.
- Resposta validada: formato e faixas; resposta malformada vira WeatherError.
- Só sai da aplicação o texto da busca ou coordenadas arredondadas a 2 casas. Nunca dados do usuário.

Parâmetros: docs oficiais em https://open-meteo.com/en/docs e https://open-meteo.com/en/docs/geocoding-api
"""

import json
import re
import urllib.error
import urllib.parse
import urllib.request

GEOCODING_SEARCH_URL = "https://geocoding-api.open-meteo.com/v1/search"
GEOCODING_GET_URL = "https://geocoding-api.open-meteo.com/v1/get"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
TIMEOUT_SECONDS = 5
MAX_RESPONSE_BYTES = 512 * 1024
SEARCH_LIMIT = 8
FORECAST_DAYS = 7
LANGUAGE = "pt"

# Campos obrigatórios da previsão (desde a primeira versão).
REQUIRED_DAILY = ("weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max")

# Campos extras (nomes oficiais em https://open-meteo.com/en/docs). Na resposta ausente ou nulo vira None;
# valor presente mas fora da faixa derruba a previsão, como os obrigatórios.
# (nome na API, nome na resposta, mínimo, máximo, casas decimais; None = inteiro)
EXTRA_DAILY = (
    ("apparent_temperature_max", "apparent_max", -90, 60, 1),
    ("apparent_temperature_min", "apparent_min", -90, 60, 1),
    ("relative_humidity_2m_mean", "humidity_mean", 0, 100, None),
    ("relative_humidity_2m_min", "humidity_min", 0, 100, None),
    ("uv_index_max", "uv_max", 0, 25, 1),
    ("precipitation_sum", "precipitation_sum", 0, 1000, 1),
    ("wind_gusts_10m_max", "wind_gust_max", 0, 400, 1),
)
# Horários do nascer e pôr do sol: texto AAAA-MM-DDTHH:MM no fuso pedido.
TIME_DAILY = (("sunrise", "sunrise"), ("sunset", "sunset"))
HORA_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
DAILY_FIELDS = ",".join(REQUIRED_DAILY + tuple(api for api, *_ in EXTRA_DAILY) + tuple(api for api, _ in TIME_DAILY))
# Chaves que todo dia da previsão tem (dias de cache antigo ganham as ausentes como None).
EXTRA_KEYS = tuple(out for _, out, *_ in EXTRA_DAILY) + tuple(out for _, out in TIME_DAILY)

WMO_SUMMARY = {
    0: "Céu limpo",
    1: "Predominantemente limpo",
    2: "Parcialmente nublado",
    3: "Nublado",
    45: "Nevoeiro",
    48: "Nevoeiro com geada",
    51: "Garoa fraca",
    53: "Garoa moderada",
    55: "Garoa forte",
    56: "Garoa congelante fraca",
    57: "Garoa congelante forte",
    61: "Chuva fraca",
    63: "Chuva moderada",
    65: "Chuva forte",
    66: "Chuva congelante fraca",
    67: "Chuva congelante forte",
    71: "Neve fraca",
    73: "Neve moderada",
    75: "Neve forte",
    77: "Grãos de neve",
    80: "Pancadas de chuva fracas",
    81: "Pancadas de chuva moderadas",
    82: "Pancadas de chuva violentas",
    85: "Pancadas de neve fracas",
    86: "Pancadas de neve fortes",
    95: "Trovoada",
    96: "Trovoada com granizo fraco",
    99: "Trovoada com granizo forte",
}


class WeatherError(Exception):
    """Falha da fonte externa: indisponível, lenta, com erro ou com resposta malformada."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Não segue redirecionamento: um 3xx vira erro."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_OPENER = urllib.request.build_opener(_NoRedirect)


def _get_json(url: str, params: dict):
    """GET https com timeout e limite de tamanho. Devolve None para 'não encontrado' (400/404)."""
    if not url.startswith("https://"):
        raise WeatherError("URL não segura.")
    full = f"{url}?{urllib.parse.urlencode(params)}"
    try:
        with _OPENER.open(full, timeout=TIMEOUT_SECONDS) as resp:
            if resp.status != 200:
                raise WeatherError(f"status {resp.status}")
            body = resp.read(MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as exc:
        if exc.code in (400, 404):
            return None
        raise WeatherError(f"status {exc.code}") from exc
    except (urllib.error.URLError, OSError, ValueError) as exc:
        raise WeatherError("falha de rede") from exc
    if len(body) > MAX_RESPONSE_BYTES:
        raise WeatherError("resposta grande demais")
    try:
        return json.loads(body)
    except ValueError as exc:
        raise WeatherError("JSON inválido") from exc


def _num(value, low, high) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise WeatherError("número inválido")
    if not low <= value <= high:
        raise WeatherError("número fora da faixa")
    return float(value)


def _text(value, required: bool = True) -> str | None:
    if value is None and not required:
        return None
    if not isinstance(value, str) or (required and not value.strip()):
        raise WeatherError("texto inválido")
    return value.strip()


def parse_city(item) -> dict:
    if not isinstance(item, dict):
        raise WeatherError("cidade inválida")
    cid = item.get("id")
    if isinstance(cid, bool) or not isinstance(cid, int) or cid <= 0:
        raise WeatherError("id inválido")
    return {
        "id": cid,
        "name": _text(item.get("name")),
        "region": _text(item.get("admin1"), required=False),
        "country": _text(item.get("country"), required=False),
        "lat": _num(item.get("latitude"), -90, 90),
        "lon": _num(item.get("longitude"), -180, 180),
        "timezone": _text(item.get("timezone"), required=False),
    }


def search_cities(query: str) -> list[dict]:
    data = _get_json(GEOCODING_SEARCH_URL, {"name": query, "count": SEARCH_LIMIT, "language": LANGUAGE, "format": "json"})
    if data is None or not isinstance(data, dict):
        raise WeatherError("busca malformada")
    results = data.get("results", [])
    if not isinstance(results, list):
        raise WeatherError("busca malformada")
    return [parse_city(item) for item in results[:SEARCH_LIMIT]]


def get_city_by_id(city_id: int) -> dict | None:
    """Cidade pelo id da busca (feita no servidor). None se o id não existe."""
    data = _get_json(GEOCODING_GET_URL, {"id": city_id, "language": LANGUAGE, "format": "json"})
    if data is None:
        return None
    if isinstance(data, dict) and data.get("error") is True:
        return None
    return parse_city(data)


def fetch_forecast(lat: float, lon: float, timezone: str | None) -> list[dict]:
    """Previsão diária. Coordenadas arredondadas a 2 casas; o fuso é o da cidade."""
    data = _get_json(
        FORECAST_URL,
        {
            "latitude": f"{round(lat, 2):.2f}",
            "longitude": f"{round(lon, 2):.2f}",
            "daily": DAILY_FIELDS,
            "timezone": timezone or "auto",
            "forecast_days": FORECAST_DAYS,
        },
    )
    if not isinstance(data, dict) or not isinstance(data.get("daily"), dict):
        raise WeatherError("previsão malformada")
    daily = data["daily"]
    times = daily.get("time")
    if not isinstance(times, list) or not times:
        raise WeatherError("previsão malformada")
    size = len(times)
    columns = {}
    for key in ("weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max"):
        values = daily.get(key)
        if not isinstance(values, list) or len(values) != size:
            raise WeatherError("previsão malformada")
        columns[key] = values

    extras = {}
    for api_key, out_key, low, high, casas in EXTRA_DAILY:
        extras[out_key] = _coluna_opcional(daily, api_key, size, _conversor_numero(low, high, casas))
    for api_key, out_key in TIME_DAILY:
        extras[out_key] = _coluna_opcional(daily, api_key, size, _hora)

    days = []
    for index, day in enumerate(times):
        if not isinstance(day, str) or len(day) != 10:
            raise WeatherError("data inválida")
        code = columns["weather_code"][index]
        code_value = None if code is None else int(_num(code, 0, 99))
        item = {
            "date": day,
            "min": _optional_num(columns["temperature_2m_min"][index], -90, 60),
            "max": _optional_num(columns["temperature_2m_max"][index], -90, 60),
            "rain_probability": _optional_int(columns["precipitation_probability_max"][index]),
            "code": code_value,
            "summary": WMO_SUMMARY.get(code_value, "Sem descrição") if code_value is not None else "Sem descrição",
        }
        for out_key in EXTRA_KEYS:
            item[out_key] = extras[out_key][index]
        days.append(item)
    return days


def completar_dia(day: dict) -> dict:
    """Dia de cache antigo, sem os campos extras: completa com None. Não valida (já foi validado)."""
    return {**{key: None for key in EXTRA_KEYS}, **day}


def _coluna_opcional(daily: dict, key: str, size: int, conversor) -> list:
    """Coluna opcional: ausente ou nula vira só None; presente precisa ter o tamanho da lista de datas."""
    values = daily.get(key)
    if values is None:
        return [None] * size
    if not isinstance(values, list) or len(values) != size:
        raise WeatherError("previsão malformada")
    return [None if value is None else conversor(value) for value in values]


def _conversor_numero(low, high, casas):
    def convert(value):
        number = _num(value, low, high)
        return int(number) if casas is None else round(number, casas)

    return convert


def _hora(value):
    if not isinstance(value, str) or not HORA_RE.match(value):
        raise WeatherError("horário inválido")
    return value


def _optional_num(value, low, high):
    return None if value is None else round(_num(value, low, high), 1)


def _optional_int(value):
    return None if value is None else int(_num(value, 0, 100))
