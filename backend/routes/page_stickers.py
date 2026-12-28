"""Adesivos soltos do caderno: por página (tipo + data). Tudo com login e posse por user_id."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from domain.adesivos_soltos import TIPOS_PAGINA
from errors import VALIDATION_ERROR, ApiError
from routes.planner_common import changes_of, write_limit
from schemas import PageStickerCreate, PageStickerUpdate, parse_body, parse_iso_strict_date
from services import page_sticker_service as svc

bp = Blueprint("page_stickers", __name__, url_prefix="/api/v1/page-stickers")


@bp.get("")
@login_required
def list_page_stickers():
    tipo = request.args.get("tipo", "")
    if tipo not in TIPOS_PAGINA:
        raise ApiError(VALIDATION_ERROR, fields={"tipo": "Tipo de página inválido."})
    try:
        dia = parse_iso_strict_date(request.args.get("data", ""))
    except ValueError:
        raise ApiError(VALIDATION_ERROR, fields={"data": "Data inválida. Use AAAA-MM-DD."}) from None
    return jsonify(svc.list_page(current_user._get_current_object(), tipo, dia))


@bp.post("")
@login_required
@write_limit
def create_page_sticker():
    data = parse_body(PageStickerCreate)
    item = svc.create_sticker(current_user._get_current_object(), data)
    return jsonify(svc.serialize(item)), 201


@bp.patch("/<int:sticker_id>")
@login_required
@write_limit
def update_page_sticker(sticker_id: int):
    data = parse_body(PageStickerUpdate)
    item = svc.update_sticker(current_user._get_current_object(), sticker_id, changes_of(data))
    return jsonify(svc.serialize(item))


@bp.delete("/<int:sticker_id>")
@login_required
@write_limit
def delete_page_sticker(sticker_id: int):
    svc.delete_sticker(current_user._get_current_object(), sticker_id)
    return "", 204
