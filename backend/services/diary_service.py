"""Notas de diário: título e corpo ligados a um dia. Limites: 20 por dia e 5000 por conta.

O texto do corpo nunca vai para log. A lista traz só o resumo (excerpt), lido com substr no SQL
para não carregar corpos inteiros.
"""

import re
from datetime import date

from sqlalchemy import func, select, update
from sqlalchemy.orm import defer

from domain.clock import as_utc, utc_now
from errors import DIARY_LIMIT_REACHED, ApiError
from extensions import db
from models import DiaryEntry, User
from services.ownership import get_owned_by

MAX_PER_DAY = 20
MAX_PER_ACCOUNT = 5000
EXCERPT_LENGTH = 120
# Pedaço do corpo lido na lista: folga para espaços e quebras que o resumo colapsa.
EXCERPT_FETCH = 400
_WHITESPACE = re.compile(r"\s+")


def _collapse(text_value: str) -> str:
    return _WHITESPACE.sub(" ", text_value).strip()


def _excerpt_of(body: str) -> str:
    return _collapse(body)[:EXCERPT_LENGTH]


def _summary(entry: DiaryEntry, excerpt: str) -> dict:
    return {
        "id": entry.id,
        "date": entry.date.isoformat(),
        "title": entry.title,
        "excerpt": excerpt,
        "created_at": as_utc(entry.created_at).isoformat(),
        "updated_at": as_utc(entry.updated_at).isoformat(),
    }


def serialize(entry: DiaryEntry) -> dict:
    """Completo: resumo mais o corpo."""
    data = _summary(entry, _excerpt_of(entry.body))
    data["body"] = entry.body
    return data


def list_summaries(user_id: int, start: date | None = None, end: date | None = None) -> list[dict]:
    """Resumos. Com intervalo: data asc. Sem intervalo: todos, data desc. Desempate: created_at, id."""
    query = select(
        DiaryEntry,
        func.length(DiaryEntry.body).label("body_len"),
        func.substr(DiaryEntry.body, 1, EXCERPT_FETCH).label("head"),
    ).options(defer(DiaryEntry.body)).where(DiaryEntry.user_id == user_id)
    if start is not None:
        query = query.where(DiaryEntry.date >= start, DiaryEntry.date <= end).order_by(
            DiaryEntry.date.asc(), DiaryEntry.created_at.asc(), DiaryEntry.id.asc()
        )
    else:
        query = query.order_by(DiaryEntry.date.desc(), DiaryEntry.created_at.desc(), DiaryEntry.id.desc())
    rows = db.session.execute(query).all()
    result = []
    for entry, body_len, head in rows:
        excerpt = _collapse(head)[:EXCERPT_LENGTH]
        # Raro: o pedaço inicial era só espaço e o corpo continua. Relê o corpo inteiro só desse item.
        if len(excerpt) < EXCERPT_LENGTH and body_len > len(head):
            excerpt = _excerpt_of(entry.body)
        result.append(_summary(entry, excerpt))
    return result


def get_entry(user_id: int, entry_id: int) -> DiaryEntry:
    return get_owned_by(DiaryEntry, user_id, entry_id)


def _lock_account(user_id: int) -> None:
    """Escrita sem efeito no usuário: no SQLite leva o lock de escrita antes da contagem,
    então dois pedidos simultâneos da mesma conta não passam do limite juntos."""
    db.session.execute(update(User).where(User.id == user_id).values(id=User.id))


def _ensure_room(user_id: int, day, exclude_id: int | None = None) -> None:
    day_query = select(func.count(DiaryEntry.id)).where(DiaryEntry.user_id == user_id, DiaryEntry.date == day)
    if exclude_id is not None:
        day_query = day_query.where(DiaryEntry.id != exclude_id)
    if db.session.scalar(day_query) >= MAX_PER_DAY:
        raise ApiError(DIARY_LIMIT_REACHED, f"Limite de {MAX_PER_DAY} notas neste dia. Apague uma para criar outra.")


def _ensure_account_room(user_id: int) -> None:
    total = db.session.scalar(select(func.count(DiaryEntry.id)).where(DiaryEntry.user_id == user_id))
    if total >= MAX_PER_ACCOUNT:
        raise ApiError(
            DIARY_LIMIT_REACHED,
            f"Limite de {MAX_PER_ACCOUNT} notas na conta. Apague uma para criar outra.",
        )


def create_entry(user_id: int, data) -> DiaryEntry:
    _lock_account(user_id)
    _ensure_account_room(user_id)
    _ensure_room(user_id, data.date)
    now = utc_now()
    entry = DiaryEntry(
        user_id=user_id,
        date=data.date,
        title=data.title,
        body=data.body,
        created_at=now,
        updated_at=now,
    )
    db.session.add(entry)
    db.session.commit()
    return entry


def update_entry(user_id: int, entry_id: int, changes: dict) -> DiaryEntry:
    entry = get_owned_by(DiaryEntry, user_id, entry_id)
    if "date" in changes and changes["date"] != entry.date:
        _lock_account(user_id)
        _ensure_room(user_id, changes["date"], exclude_id=entry.id)
        entry.date = changes["date"]
    for field in ("title", "body"):
        if field in changes:
            setattr(entry, field, changes[field])
    entry.updated_at = utc_now()
    db.session.commit()
    return entry


def delete_entry(user_id: int, entry_id: int) -> None:
    entry = get_owned_by(DiaryEntry, user_id, entry_id)
    db.session.delete(entry)
    db.session.commit()
