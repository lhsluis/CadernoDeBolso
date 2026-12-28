"""Cores salvas pelo usuário (paleta do color picker). No máximo 24."""

from sqlalchemy import func, select

from errors import COLOR_LIMIT_REACHED, ApiError
from extensions import db
from models import UserColor

MAX_COLORS = 24


def list_colors(user_id: int) -> list[str]:
    return list(
        db.session.scalars(select(UserColor.color).where(UserColor.user_id == user_id).order_by(UserColor.id))
    )


def add_color(user_id: int, color: str) -> list[str]:
    """Idempotente: cor repetida não gera erro nem duplicata."""
    exists = db.session.scalar(select(UserColor.id).where(UserColor.user_id == user_id, UserColor.color == color))
    if exists is None:
        count = db.session.scalar(select(func.count(UserColor.id)).where(UserColor.user_id == user_id))
        if count >= MAX_COLORS:
            raise ApiError(COLOR_LIMIT_REACHED)
        db.session.add(UserColor(user_id=user_id, color=color))
        db.session.commit()
    return list_colors(user_id)


def remove_color(user_id: int, color: str) -> None:
    """Idempotente: cor que não existe também responde 204."""
    db.session.execute(
        UserColor.__table__.delete().where(UserColor.user_id == user_id, UserColor.color == color)
    )
    db.session.commit()
