"""Categorias do caderno: até 40 por usuário, nome único sem diferenciar caixa nem acento."""

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from domain.clock import utc_now
from domain.text_search import fold
from errors import CATEGORY_EXISTS, CATEGORY_LIMIT_REACHED, ApiError
from extensions import db
from models import Category
from services.ownership import get_owned_by

MAX_CATEGORIES = 40


def serialize(category: Category) -> dict:
    return {"id": category.id, "name": category.name, "color": category.color, "position": category.position}


def list_categories(user_id: int) -> list[Category]:
    return list(
        db.session.scalars(
            select(Category).where(Category.user_id == user_id).order_by(Category.position, Category.id)
        )
    )


def _ensure_name_free(user_id: int, name: str, exclude_id: int | None = None) -> None:
    query = select(Category.id).where(Category.user_id == user_id, Category.name_key == fold(name))
    if exclude_id is not None:
        query = query.where(Category.id != exclude_id)
    if db.session.scalar(query) is not None:
        raise ApiError(CATEGORY_EXISTS)


def create_category(user_id: int, data) -> Category:
    count = db.session.scalar(select(func.count(Category.id)).where(Category.user_id == user_id))
    if count >= MAX_CATEGORIES:
        raise ApiError(CATEGORY_LIMIT_REACHED)
    _ensure_name_free(user_id, data.name)
    position = data.position
    if position is None:
        top = db.session.scalar(select(func.max(Category.position)).where(Category.user_id == user_id))
        position = 0 if top is None else top + 1
    now = utc_now()
    category = Category(
        user_id=user_id,
        name=data.name,
        name_key=fold(data.name),
        color=data.color,
        position=position,
        created_at=now,
        updated_at=now,
    )
    db.session.add(category)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError(CATEGORY_EXISTS) from None
    return category


def update_category(user_id: int, category_id: int, changes: dict) -> Category:
    category = get_owned_by(Category, user_id, category_id)
    if "name" in changes:
        _ensure_name_free(user_id, changes["name"], exclude_id=category.id)
        category.name = changes["name"]
        category.name_key = fold(changes["name"])
    if "color" in changes:
        category.color = changes["color"]
    if "position" in changes:
        category.position = changes["position"]
    category.updated_at = utc_now()
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError(CATEGORY_EXISTS) from None
    return category


def delete_category(user_id: int, category_id: int) -> None:
    category = get_owned_by(Category, user_id, category_id)
    db.session.delete(category)  # atividades ligadas ficam sem categoria (SET NULL)
    db.session.commit()
