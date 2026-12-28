"""Helpers compartilhados pelas rotas do caderno."""

from flask import request
from flask_login import current_user

from errors import VALIDATION_ERROR, ApiError
from extensions import limiter
from schemas import parse_iso_strict_date

WRITE_LIMIT = "120 per minute"


def write_limit(view):
    """Escritas do caderno: 120 por minuto por usuário. Leituras não passam por aqui."""
    return limiter.limit(WRITE_LIMIT, key_func=lambda: f"planner-write:{current_user.id}")(view)


def changes_of(data) -> dict:
    """Só os campos que vieram no corpo, com os objetos já validados (não dicts)."""
    return {name: getattr(data, name) for name in data.model_fields_set}


def parse_path_date(raw: str, field: str = "occurrence_date"):
    try:
        return parse_iso_strict_date(raw)
    except ValueError:
        raise ApiError(VALIDATION_ERROR, fields={field: "Data inválida. Use AAAA-MM-DD."}) from None


def user_id() -> int:
    return current_user.id


def query_text(key: str) -> str:
    return request.args.get(key, "")
