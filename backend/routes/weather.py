"""Previsão do tempo: busca de cidade, cidade do usuário e previsão. Dados do tempo por Open-Meteo.com."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from extensions import limiter
from routes.planner_common import user_id
from schemas import CityPick, parse_body, parse_city_query
from services import auth_service, weather_service as svc

bp = Blueprint("weather", __name__, url_prefix="/api/v1/weather")
SEARCH_LIMIT = "30 per minute"


def _user():
    return current_user._get_current_object()


@bp.get("/cities")
@login_required
@limiter.limit(SEARCH_LIMIT, key_func=lambda: f"weather-search:{user_id()}")
def search_cities():
    term = parse_city_query(request.args)
    return jsonify(svc.search_cities(term))


@bp.put("/city")
@login_required
def choose_city():
    data = parse_body(CityPick)
    svc.choose_city(_user(), data.id)
    return jsonify(_user().to_public_dict())


@bp.delete("/city")
@login_required
def clear_city():
    svc.clear_city(_user())
    return "", 204


@bp.get("/forecast")
@login_required
def forecast():
    return jsonify(svc.get_forecast(_user()))
