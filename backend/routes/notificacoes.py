"""Sino de notificações dos lembretes: lista paginada, contador, marcar como lida, apagar e limpar.
Tudo com login e posse por user_id. Leituras com limite de taxa; escritas com o limite do caderno."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from errors import NOT_FOUND, VALIDATION_ERROR, ApiError
from extensions import limiter
from routes.planner_common import parse_path_date, write_limit
from schemas import StrictModel, parse_body
from services import notificacao_service as svc
from pydantic import Field

bp = Blueprint("notificacoes", __name__, url_prefix="/api/v1/notificacoes")
READ_LIMIT = "240 per minute"


class OcorrenciaLidaIn(StrictModel):
    activity_id: int = Field(gt=0)
    occurrence_date: str = Field(min_length=10, max_length=10)


@bp.get("")
@login_required
@limiter.limit(READ_LIMIT, key_func=lambda: f"notif-read:{current_user.id}")
def listar():
    try:
        limite = int(request.args.get("limite", "20"))
    except ValueError:
        raise ApiError(VALIDATION_ERROR, fields={"limite": "Use um número de 1 a 50."}) from None
    if not 1 <= limite <= 50:
        raise ApiError(VALIDATION_ERROR, fields={"limite": "Use um número de 1 a 50."})
    cursor = request.args.get("cursor") or None
    if cursor is not None:
        try:
            svc.decodificar_cursor(cursor)
        except ValueError:
            raise ApiError(VALIDATION_ERROR, fields={"cursor": "Cursor inválido."}) from None
    itens, proximo = svc.listar(current_user.id, limite, cursor)
    return jsonify({"items": itens, "proximo": proximo, "nao_lidas": svc.contar_nao_lidas(current_user.id)})


@bp.get("/contagem")
@login_required
@limiter.limit(READ_LIMIT, key_func=lambda: f"notif-read:{current_user.id}")
def contagem():
    return jsonify({"nao_lidas": svc.contar_nao_lidas(current_user.id)})


@bp.put("/<int:item_id>/lida")
@login_required
@write_limit
def marcar_lida(item_id: int):
    if not svc.marcar_lida(current_user.id, item_id):
        raise ApiError(NOT_FOUND)
    return "", 204


@bp.post("/lida-por-ocorrencia")
@login_required
@write_limit
def lida_por_ocorrencia():
    """Tocar no aviso do celular: marca o item da ocorrência como lido."""
    data = parse_body(OcorrenciaLidaIn)
    svc.marcar_por_ocorrencia(current_user.id, data.activity_id, parse_path_date(data.occurrence_date))
    return "", 204


@bp.post("/marcar-todas-lidas")
@login_required
@write_limit
def marcar_todas():
    svc.marcar_todas(current_user.id)
    return "", 204


@bp.delete("/<int:item_id>")
@login_required
@write_limit
def apagar(item_id: int):
    if not svc.apagar(current_user.id, item_id):
        raise ApiError(NOT_FOUND)
    return "", 204


@bp.delete("")
@login_required
@write_limit
def limpar():
    svc.limpar(current_user.id)
    return "", 204
