"""Cores salvas do color picker."""

import re

from flask import Blueprint, jsonify
from flask_login import login_required

from errors import NOT_FOUND, ApiError
from routes.planner_common import user_id, write_limit
from schemas import ColorIn, parse_body
from services import color_service as svc

bp = Blueprint("colors", __name__, url_prefix="/api/v1/colors")
HEX6 = re.compile(r"^[0-9a-fA-F]{6}$")


@bp.get("")
@login_required
def list_colors():
    return jsonify({"colors": svc.list_colors(user_id())})


@bp.post("")
@login_required
@write_limit
def add_color():
    data = parse_body(ColorIn)
    return jsonify({"colors": svc.add_color(user_id(), data.color)}), 201


@bp.delete("/<string:hex6>")
@login_required
@write_limit
def remove_color(hex6: str):
    if not HEX6.match(hex6):
        raise ApiError(NOT_FOUND)
    svc.remove_color(user_id(), "#" + hex6.lower())
    return "", 204
