"""Rotas de convites (somente admin). Admin só vê e revoga os próprios convites."""

from flask import Blueprint, jsonify
from flask_login import current_user, login_required

from decorators import admin_required
from domain.clock import as_utc
from extensions import limiter
from schemas import InviteCreateSchema, parse_body
from services import invite_service

bp = Blueprint("invites", __name__, url_prefix="/api/v1/invites")


def _serialize(invite, used_by=None) -> dict:
    """Dados do convite para o admin. O status é calculado, não guardado.

    used_by: o User que usou o convite (ou None). Só dados de cadastro, sem hash.
    """
    if invite.used_at is not None:
        status = "used"
    elif invite.revoked_at is not None:
        status = "revoked"
    elif invite_service.is_pending(invite):
        status = "pending"
    else:
        status = "expired"
    return {
        "id": invite.id,
        "code": invite.code,
        "status": status,
        "created_at": as_utc(invite.created_at).isoformat(),
        "expires_at": as_utc(invite.expires_at).isoformat(),
        "used_at": as_utc(invite.used_at).isoformat() if invite.used_at else None,
        "revoked_at": as_utc(invite.revoked_at).isoformat() if invite.revoked_at else None,
        "used_by": (
            {
                "id": used_by.id,
                "email": used_by.email,
                "first_name": used_by.first_name,
                "last_name": used_by.last_name or None,
            }
            if used_by is not None
            else None
        ),
    }


@bp.post("")
@login_required
@admin_required
@limiter.limit("10 per day", key_func=lambda: f"invites-create:{current_user.id}")
def create_invites():
    data = parse_body(InviteCreateSchema)
    invites = invite_service.create_invites(current_user.id, data.count, data.minutes)
    return jsonify([_serialize(invite) for invite in invites]), 201


@bp.get("")
@login_required
@admin_required
def list_invites():
    rows = invite_service.list_for_creator(current_user.id)
    return jsonify([_serialize(invite, used_by) for invite, used_by in rows])


@bp.delete("/<int:invite_id>")
@login_required
@admin_required
@limiter.limit("10 per minute")
def revoke_invite(invite_id: int):
    invite_service.revoke(current_user.id, invite_id)
    return "", 204
