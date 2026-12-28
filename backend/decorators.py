"""Decoradores de autorização. Usar sempre depois de @login_required."""

from functools import wraps

from flask_login import current_user
from sqlalchemy import select

from errors import FORBIDDEN, UNAUTHENTICATED, ApiError
from extensions import db
from models import User


def admin_required(view):
    """Permite só administradores. Relê is_admin do banco a cada request:
    revogar o admin vale imediatamente, mesmo com sessão ativa."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        if not current_user.is_authenticated:
            raise ApiError(UNAUTHENTICATED)
        is_admin = db.session.scalar(
            select(User.is_admin).where(User.id == current_user.id)
        )
        if not is_admin:
            raise ApiError(FORBIDDEN, "Acesso restrito a administradores.")
        return view(*args, **kwargs)

    return wrapper
