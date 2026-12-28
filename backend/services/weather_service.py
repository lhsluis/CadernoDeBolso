"""Previsão do tempo: busca de cidade, escolha da cidade do usuário e previsão com cache.

Cache em memória do processo, com tamanho limitado (o mais antigo sai primeiro):
- busca: 24 h por texto pesquisado;
- previsão: 1 h por cidade (compartilhada entre usuários da mesma cidade). Com falha externa,
  o último valor é devolvido com stale=true por até 12 h; depois disso, WEATHER_UNAVAILABLE (503).
"""

from collections import OrderedDict
from datetime import datetime, timedelta

from domain import clock
from errors import NOT_FOUND, WEATHER_UNAVAILABLE, ApiError
from extensions import db
from integrations import open_meteo
from integrations.open_meteo import WeatherError

SEARCH_TTL = timedelta(hours=24)
FORECAST_FRESH = timedelta(hours=1)
FORECAST_STALE_MAX = timedelta(hours=12)
SEARCH_CACHE_SIZE = 500
FORECAST_CACHE_SIZE = 256


class BoundedCache:
    """Dicionário com validade e tamanho máximo. Ao estourar, sai a entrada mais antiga."""

    def __init__(self, size: int) -> None:
        self.size = size
        self._items: OrderedDict = OrderedDict()

    def get(self, key):
        return self._items.get(key)

    def put(self, key, value) -> None:
        self._items[key] = value
        self._items.move_to_end(key)
        while len(self._items) > self.size:
            self._items.popitem(last=False)

    def clear(self) -> None:
        self._items.clear()


_search_cache = BoundedCache(SEARCH_CACHE_SIZE)
_forecast_cache = BoundedCache(FORECAST_CACHE_SIZE)


def reset_caches() -> None:
    _search_cache.clear()
    _forecast_cache.clear()


def _enabled() -> None:
    from flask import current_app

    if not current_app.config.get("WEATHER_ENABLED", True):
        raise ApiError(WEATHER_UNAVAILABLE, "Previsão do tempo desligada neste servidor.")


def search_cities(query: str) -> list[dict]:
    """Cidades que batem com o texto, em português. Só o texto da busca sai do servidor."""
    _enabled()
    key = query.casefold().strip()
    now = clock.utc_now()
    entry = _search_cache.get(key)
    if entry is not None and now - entry[0] < SEARCH_TTL:
        return entry[1]
    try:
        results = open_meteo.search_cities(query.strip())
    except WeatherError as exc:
        raise ApiError(WEATHER_UNAVAILABLE) from exc
    public = [{"id": c["id"], "name": c["name"], "region": c["region"], "country": c["country"]} for c in results]
    _search_cache.put(key, (now, public))
    return public


def choose_city(user, city_id: int) -> None:
    """Grava no usuário a cidade com esse id. Coordenadas vêm do servidor, nunca do cliente."""
    _enabled()
    try:
        city = open_meteo.get_city_by_id(city_id)
    except WeatherError as exc:
        raise ApiError(WEATHER_UNAVAILABLE) from exc
    if city is None:
        raise ApiError(NOT_FOUND, "Cidade não encontrada. Faça a busca de novo.")
    user.city_name = city["name"]
    user.city_region = city["region"]
    user.city_country = city["country"]
    user.city_lat = city["lat"]
    user.city_lon = city["lon"]
    user.city_timezone = city["timezone"]
    db.session.commit()


def clear_city(user) -> None:
    user.city_name = None
    user.city_region = None
    user.city_country = None
    user.city_lat = None
    user.city_lon = None
    user.city_timezone = None
    db.session.commit()


def _iso(moment: datetime) -> str:
    return moment.isoformat()


def get_forecast(user) -> dict:
    """Previsão da cidade do usuário. Sem cidade: 200 com city null e days []."""
    if user.city_lat is None or user.city_lon is None:
        return {"city": None, "updated_at": None, "stale": False, "days": []}
    _enabled()
    city = {"name": user.city_name, "region": user.city_region, "country": user.city_country}
    key = (round(user.city_lat, 2), round(user.city_lon, 2), user.city_timezone)
    now = clock.utc_now()
    entry = _forecast_cache.get(key)
    if entry is not None and now - entry[0] < FORECAST_FRESH:
        return {"city": city, "updated_at": _iso(entry[0]), "stale": False, "days": [open_meteo.completar_dia(d) for d in entry[1]]}
    try:
        days = open_meteo.fetch_forecast(user.city_lat, user.city_lon, user.city_timezone)
    except WeatherError:
        if entry is not None and now - entry[0] <= FORECAST_STALE_MAX:
            return {"city": city, "updated_at": _iso(entry[0]), "stale": True, "days": [open_meteo.completar_dia(d) for d in entry[1]]}
        raise ApiError(WEATHER_UNAVAILABLE) from None
    _forecast_cache.put(key, (now, days))
    return {"city": city, "updated_at": _iso(now), "stale": False, "days": days}
