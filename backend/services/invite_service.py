"""Convites de cadastro: criação, consumo atômico, listagem e revogação."""

from datetime import datetime, timedelta

from sqlalchemy import select, update

from domain.clock import as_utc, utc_now
from domain.invite_code import generate_code
from errors import INVITE_INVALID, INVITE_NOT_PENDING, NOT_FOUND, ApiError
from extensions import db
from models import InviteCode, User

DEFAULT_MINUTES = 30


def create_invites(
    created_by_user_id: int | None,
    count: int = 1,
    minutes: int = DEFAULT_MINUTES,
) -> list[InviteCode]:
    """Cria convites de uso único. created_by_user_id=None quando vem da CLI."""
    now = utc_now()
    expires_at = now + timedelta(minutes=minutes)
    invites = [
        InviteCode(
            code=generate_code(),
            created_at=now,
            expires_at=expires_at,
            created_by_user_id=created_by_user_id,
        )
        for _ in range(count)
    ]
    db.session.add_all(invites)
    db.session.commit()
    return invites


def consume(code: str, user_id: int) -> None:
    """Marca o convite como usado por user_id, de forma atômica.

    Um único UPDATE com as condições (não usado e não expirado). Se nenhuma linha
    mudou, o convite é inválido. Não faz commit: quem chama controla a transação
    (o cadastro inteiro faz rollback se isso falhar).
    """
    now = utc_now()
    result = db.session.execute(
        update(InviteCode)
        .where(
            InviteCode.code == code,
            InviteCode.used_at.is_(None),
            InviteCode.revoked_at.is_(None),
            InviteCode.expires_at > now,
        )
        .values(used_at=now, used_by_user_id=user_id)
    )
    if result.rowcount != 1:
        raise ApiError(INVITE_INVALID)


def is_pending(invite: InviteCode, now: datetime | None = None) -> bool:
    """Convite ainda pode ser usado: não usado, não revogado e não expirado."""
    current = now or utc_now()
    return invite.used_at is None and invite.revoked_at is None and as_utc(invite.expires_at) > current


def list_for_creator(user_id: int) -> list[tuple[InviteCode, User | None]]:
    """Convites criados por este usuário, do mais novo para o mais antigo."""
    rows = db.session.execute(
        select(InviteCode, User)
        .outerjoin(User, User.id == InviteCode.used_by_user_id)
        .where(InviteCode.created_by_user_id == user_id)
        .order_by(InviteCode.created_at.desc(), InviteCode.id.desc())
    )
    return [(invite, used_by) for invite, used_by in rows]


def revoke(user_id: int, invite_id: int) -> None:
    """Revoga um convite pendente criado por este usuário. Outro dono responde NOT_FOUND."""
    invite = db.session.scalar(
        select(InviteCode).where(
            InviteCode.id == invite_id,
            InviteCode.created_by_user_id == user_id,
        )
    )
    if invite is None:
        raise ApiError(NOT_FOUND)

    now = utc_now()
    if not is_pending(invite, now):
        raise ApiError(INVITE_NOT_PENDING)

    invite.expires_at = now
    invite.revoked_at = now
    db.session.commit()


def expire_pending_for(user_id: int) -> int:
    """Expira todos os convites pendentes criados por user_id (CLI: promote --revoke). Devolve quantos foram."""
    now = utc_now()
    result = db.session.execute(
        update(InviteCode)
        .where(
            InviteCode.created_by_user_id == user_id,
            InviteCode.used_at.is_(None),
            InviteCode.revoked_at.is_(None),
            InviteCode.expires_at > now,
        )
        .values(expires_at=now)
    )
    db.session.commit()
    return result.rowcount
