"""Post-its do caderno: dia e semana. Tudo com login e posse por user_id."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from routes.planner_common import changes_of, write_limit
from schemas import NoteCreate, NoteUpdate, parse_body, parse_date_range
from services import note_service as svc

bp = Blueprint("notes", __name__, url_prefix="/api/v1/notes")


@bp.get("")
@login_required
def list_notes():
    start, end = parse_date_range(request.args)
    return jsonify(svc.list_notes(current_user._get_current_object(), start, end))


@bp.post("")
@login_required
@write_limit
def create_note():
    data = parse_body(NoteCreate)
    note = svc.create_note(current_user._get_current_object(), data)
    return jsonify(svc.serialize(note)), 201


@bp.patch("/<int:note_id>")
@login_required
@write_limit
def update_note(note_id: int):
    data = parse_body(NoteUpdate)
    note = svc.update_note(current_user._get_current_object(), note_id, changes_of(data))
    return jsonify(svc.serialize(note))


@bp.delete("/<int:note_id>")
@login_required
@write_limit
def delete_note(note_id: int):
    svc.delete_note(current_user._get_current_object(), note_id)
    return "", 204
