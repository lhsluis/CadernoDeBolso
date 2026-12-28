"""Consumo único de desafios e estados (passkey, login em duas etapas), registrado no servidor.

O cookie de sessão é do cliente: quem o guarda pode reenviá-lo. Por isso, o uso único não depende da sessão:
cada valor consumido vira um hash em used_tokens (chave única). Inserir de novo falha, mesmo entre processos.
Consumir é gravado na hora (commit próprio), então vale também quando a verificação seguinte falha.
"""

import hashlib
from datetime import datetime

from sqlalchemy import delete, exists, select
from sqlalchemy.exc import IntegrityError

from domain import clock
from extensions import db
from models import UsedToken


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _purge_expired() -> None:
    db.session.execute(delete(UsedToken).where(UsedToken.expires_at < clock.utc_now()))


def is_used(value: str) -> bool:
    return bool(db.session.scalar(select(exists().where(UsedToken.digest == _digest(value)))))


def consume(value: str, expires_at: datetime) -> bool:
    """Marca o valor como usado. True na primeira vez; False se já tinha sido consumido. Commit próprio."""
    _purge_expired()
    db.session.add(UsedToken(digest=_digest(value), expires_at=expires_at))
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return False
    return True
