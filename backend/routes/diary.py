"""Notas de diário: título e corpo ligados a um dia. Tudo com login e posse por user_id."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from routes.planner_common import changes_of, write_limit
from schemas import DiaryCreate, DiaryUpdate, parse_body, parse_date_range
from services import diary_service as svc

bp = Blueprint("diary", __name__, url_prefix="/api/v1/diary")

# Corpo de 20000 emojis em JSON (escapados) passa de 16 KB; só esta rota sobe o teto.
DIARY_MAX_BODY_BYTES = 256 * 1024


def diary_body_limit():
    """App-level, registrado antes do CSRF (ver app.py). Só POST e PATCH de /api/v1/diary."""
    if request.path.startswith("/api/v1/diary") and request.method in ("POST", "PATCH"):
        request.max_content_length = DIARY_MAX_BODY_BYTES


@bp.get("")
@login_required
def list_diary():
    if "from" not in request.args and "to" not in request.args:
        return jsonify(svc.list_summaries(current_user.id))
    start, end = parse_date_range(request.args)
    return jsonify(svc.list_summaries(current_user.id, start, end))


@bp.get("/<int:entry_id>")
@login_required
def get_diary(entry_id: int):
    return jsonify(svc.serialize(svc.get_entry(current_user.id, entry_id)))


@bp.post("")
@login_required
@write_limit
def create_diary():
    data = parse_body(DiaryCreate)
    entry = svc.create_entry(current_user.id, data)
    return jsonify(svc.serialize(entry)), 201


@bp.patch("/<int:entry_id>")
@login_required
@write_limit
def update_diary(entry_id: int):
    data = parse_body(DiaryUpdate)
    entry = svc.update_entry(current_user.id, entry_id, changes_of(data))
    return jsonify(svc.serialize(entry))


@bp.delete("/<int:entry_id>")
@login_required
@write_limit
def delete_diary(entry_id: int):
    svc.delete_entry(current_user.id, entry_id)
    return "", 204
