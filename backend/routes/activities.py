"""Atividades do caderno: séries, ocorrências, conclusão e busca. Tudo com login e posse por user_id."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from errors import VALIDATION_ERROR, ApiError
from routes.planner_common import changes_of, parse_path_date, user_id, write_limit
from schemas import ActivityCreate, ActivityUpdate, DoneIn, OccurrenceUpdate, parse_body, parse_date_range
from services import activity_service as svc
from services import push_service

bp = Blueprint("activities", __name__, url_prefix="/api/v1/activities")
SEARCH_MIN, SEARCH_MAX = 2, 60


@bp.get("")
@login_required
def list_activities():
    start, end = parse_date_range(request.args)
    return jsonify(svc.list_occurrences(user_id(), start, end))


@bp.get("/search")
@login_required
def search_activities():
    term = request.args.get("q", "").strip()
    if not SEARCH_MIN <= len(term) <= SEARCH_MAX:
        raise ApiError(VALIDATION_ERROR, fields={"q": "Use de 2 a 60 caracteres."})
    return jsonify(svc.search(user_id(), term))


@bp.post("")
@login_required
@write_limit
def create_activity():
    data = parse_body(ActivityCreate)
    activity = svc.create_activity(user_id(), data)
    return jsonify(svc.serialize_series(activity, user_id())), 201


@bp.get("/<int:activity_id>")
@login_required
def get_activity(activity_id: int):
    activity = svc.get_series(user_id(), activity_id)
    return jsonify(svc.serialize_series(activity, user_id()))


@bp.patch("/<int:activity_id>")
@login_required
@write_limit
def update_activity(activity_id: int):
    data = parse_body(ActivityUpdate)
    activity = svc.get_series(user_id(), activity_id)
    activity = svc.update_activity(user_id(), activity, changes_of(data))
    push_service.after_change(current_user._get_current_object(), activity)
    return jsonify(svc.serialize_series(activity, user_id()))


@bp.delete("/<int:activity_id>")
@login_required
@write_limit
def delete_activity(activity_id: int):
    activity = svc.get_series(user_id(), activity_id)
    svc.delete_series(user_id(), activity)
    return "", 204


@bp.patch("/<int:activity_id>/occurrences/<string:occurrence>")
@login_required
@write_limit
def update_occurrence(activity_id: int, occurrence: str):
    occ = parse_path_date(occurrence)
    data = parse_body(OccurrenceUpdate)
    activity = svc.get_series(user_id(), activity_id)
    item = svc.update_occurrence(user_id(), activity, occ, changes_of(data))
    push_service.after_change(current_user._get_current_object(), activity)
    return jsonify(item)


@bp.delete("/<int:activity_id>/occurrences/<string:occurrence>")
@login_required
@write_limit
def cancel_occurrence(activity_id: int, occurrence: str):
    occ = parse_path_date(occurrence)
    activity = svc.get_series(user_id(), activity_id)
    svc.cancel_occurrence(activity, occ)
    push_service.after_change(current_user._get_current_object(), activity)
    return "", 204


@bp.put("/<int:activity_id>/done")
@login_required
@write_limit
def set_done(activity_id: int):
    data = parse_body(DoneIn)
    activity = svc.get_series(user_id(), activity_id)
    svc.set_done(activity, data.done, data.occurrence_date)
    push_service.after_change(current_user._get_current_object(), activity)
    return "", 204
