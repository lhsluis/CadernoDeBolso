"""Categorias do caderno."""

from flask import Blueprint, jsonify
from flask_login import login_required

from routes.planner_common import changes_of, user_id, write_limit
from schemas import CategoryCreate, CategoryUpdate, parse_body
from services import category_service as svc

bp = Blueprint("categories", __name__, url_prefix="/api/v1/categories")


@bp.get("")
@login_required
def list_categories():
    return jsonify([svc.serialize(c) for c in svc.list_categories(user_id())])


@bp.post("")
@login_required
@write_limit
def create_category():
    data = parse_body(CategoryCreate)
    return jsonify(svc.serialize(svc.create_category(user_id(), data))), 201


@bp.patch("/<int:category_id>")
@login_required
@write_limit
def update_category(category_id: int):
    data = parse_body(CategoryUpdate)
    category = svc.update_category(user_id(), category_id, changes_of(data))
    return jsonify(svc.serialize(category))


@bp.delete("/<int:category_id>")
@login_required
@write_limit
def delete_category(category_id: int):
    svc.delete_category(user_id(), category_id)
    return "", 204
