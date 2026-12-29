"""Rotas de usuários (somente admin): gerar link de redefinição de senha pelo e-mail do usuário."""

from flask import Blueprint, jsonify
from flask_login import current_user, login_required
from sqlalchemy import select

from decorators import admin_required
from domain.clock import as_utc
from errors import NOT_FOUND, VALIDATION_ERROR, ApiError
from extensions import db, limiter
from models import User
from schemas import ResetLinkCreateSchema, parse_body
from services import auth_service, password_reset_service

bp = Blueprint("users", __name__, url_prefix="/api/v1/users")
MSG_PROPRIA_CONTA = "Para trocar a sua própria senha, use o Perfil."


@bp.post("/password-reset-link")
@login_required
@admin_required
@limiter.limit("5 per minute", key_func=lambda: f"users-reset-link:{current_user.id}")
def create_reset_link():
    data = parse_body(ResetLinkCreateSchema)
    admin = current_user._get_current_object()
    # Confirma a senha do admin antes de tudo. Conta o limite mesmo se errar.
    auth_service.check_current_password(admin, data.admin_password)
    if data.email == admin.email:
        raise ApiError(VALIDATION_ERROR, MSG_PROPRIA_CONTA, fields={"email": MSG_PROPRIA_CONTA})
    target = db.session.scalar(select(User).where(User.email == data.email))
    if target is None:
        raise ApiError(NOT_FOUND, "Não há conta com esse e-mail.")
    token, expires_at = password_reset_service.create_link(admin, target)
    return (
        jsonify(
            {
                "email": target.email,
                "first_name": target.first_name,
                "token": token,
                "expires_at": as_utc(expires_at).isoformat(),
            }
        ),
        201,
    )
