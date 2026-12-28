"""Isolamento de dados por usuário.

Regra central: toda consulta a dados do usuário filtra pelo dono.
Recurso de outro usuário responde NOT_FOUND (igual a recurso inexistente),
nunca FORBIDDEN, para não revelar que o id existe.
"""

from flask_login import current_user
from sqlalchemy import select

from errors import NOT_FOUND, ApiError
from extensions import db


def get_owned_or_404(model, obj_id: int):
    """Busca um registro pelo id, restrito ao usuário logado.

    O model precisa ter a coluna user_id. Se não tiver, é erro de programação
    e a exceção aparece cedo (TypeError), em vez de vazar dados.
    """
    if not hasattr(model, "user_id"):
        raise TypeError(f"{model.__name__} não tem user_id: não pode usar get_owned_or_404.")

    obj = db.session.scalar(
        select(model).where(model.id == obj_id, model.user_id == current_user.id)
    )
    if obj is None:
        raise ApiError(NOT_FOUND)
    return obj


def get_owned_by(model, user_id: int, obj_id: int):
    """Mesma regra de get_owned_or_404, para serviços que recebem o user_id explicitamente."""
    if not hasattr(model, "user_id"):
        raise TypeError(f"{model.__name__} não tem user_id.")
    obj = db.session.scalar(select(model).where(model.id == obj_id, model.user_id == user_id))
    if obj is None:
        raise ApiError(NOT_FOUND)
    return obj
