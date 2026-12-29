"""Link de redefinição de senha: o admin gera, a pessoa usa uma vez em até 24 h.

Só o SHA-256 do token vai para o banco. Gerar o link não mexe na conta: a senha e as sessões atuais
continuam até o link ser usado. O uso consome o link de forma atômica (UPDATE condicional) e não abre sessão.
"""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta

from sqlalchemy import and_, delete, or_, select, update
from werkzeug.security import generate_password_hash

from domain.clock import utc_now
from errors import RESET_LINK_INVALID, ApiError
from extensions import db
from models import PasswordResetToken, User
from services import push_service

LINK_HOURS = 24
security_log = logging.getLogger("caderno.seguranca")


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_link(admin: User, target: User) -> tuple[str, datetime]:
    """Gera um link novo para a conta. Os pendentes da conta e os vencidos saem. Devolve (token, expira em)."""
    now = utc_now()
    db.session.execute(
        delete(PasswordResetToken).where(
            or_(
                and_(PasswordResetToken.user_id == target.id, PasswordResetToken.used_at.is_(None)),
                PasswordResetToken.expires_at < now,
            )
        ).execution_options(synchronize_session=False)
    )
    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(hours=LINK_HOURS)
    db.session.add(
        PasswordResetToken(
            user_id=target.id,
            created_by_user_id=admin.id,
            token_hash=_digest(token),
            created_at=now,
            expires_at=expires_at,
        )
    )
    db.session.commit()
    security_log.warning(
        "link de redefinição gerado (admin id=%s, usuario id=%s); válido por %s h",
        admin.id,
        target.id,
        LINK_HOURS,
    )
    return token, expires_at


def use_link(token: str, new_password: str) -> None:
    """Troca a senha pelo link. Qualquer link que não sirva (inexistente, usado, vencido, substituído) dá o mesmo erro.

    A senha nova já foi validada pelo schema: senha fraca não gasta o link.
    """
    now = utc_now()
    linha = db.session.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == _digest(token),
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now,
        )
    )
    if linha is None:
        raise ApiError(RESET_LINK_INVALID)
    # Consumo atômico: só uma requisição marca o link como usado.
    marcados = db.session.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.id == linha.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now,
        )
        .values(used_at=now)
        .execution_options(synchronize_session=False)
    ).rowcount
    if marcados != 1:
        db.session.rollback()
        raise ApiError(RESET_LINK_INVALID)

    user = db.session.get(User, linha.user_id)
    user.password_hash = generate_password_hash(new_password)
    user.session_version += 1  # sessões antigas caem
    push_service.forget_devices(user.id)
    user.must_change_password = False
    user.temp_password_until = None
    # Os outros links da conta saem; este fica marcado como usado.
    db.session.execute(
        delete(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.id != linha.id)
        .execution_options(synchronize_session=False)
    )
    db.session.commit()
    security_log.warning("link de redefinição usado (usuario id=%s); sessões encerradas", user.id)


def revoke_links_of_admin(admin_id: int) -> int:
    """Apaga os links pendentes criados por este admin (CLI: promote --revoke). Devolve quantos foram."""
    resultado = db.session.execute(
        delete(PasswordResetToken).where(
            PasswordResetToken.created_by_user_id == admin_id,
            PasswordResetToken.used_at.is_(None),
        )
        .execution_options(synchronize_session=False)
    )
    db.session.commit()
    return resultado.rowcount
