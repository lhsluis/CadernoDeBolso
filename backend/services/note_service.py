"""Post-its do caderno. Escopo "day": a data é o dia. Escopo "week": a data é a segunda-feira
da semana do usuário (ver domain/weeks.py). No máximo 12 por dia ou por semana."""

import json
from datetime import date, timedelta

from sqlalchemy import func, select

from domain.clock import utc_now
from domain.weeks import week_monday, week_span
from errors import NOTE_LIMIT_REACHED, ApiError
from extensions import db
from models import Note
from services.ownership import get_owned_by

MAX_PER_BUCKET = 12
DEFAULT_COLOR = "#f2de9b"


def serialize(note: Note) -> dict:
    return {
        "id": note.id,
        "scope": note.scope,
        "date": note.date.isoformat(),
        "text": note.text,
        "color": note.color,
        "position": note.position,
        "stickers": json.loads(note.stickers or "[]"),
    }


def _stickers_json(stickers) -> str:
    """Lista validada (NoteStickerIn) para o texto guardado no banco."""
    return json.dumps(
        [{"emoji": s.emoji, "x": s.x, "y": s.y} for s in (stickers or [])],
        ensure_ascii=False,
        separators=(",", ":"),
    )


def normalize_date(user, scope: str, day: date) -> date:
    """Post-it de dia guarda o próprio dia; post-it de semana guarda a segunda da semana do usuário."""
    return day if scope == "day" else week_monday(day, user.week_start)


def _bucket_count(user_id: int, scope: str, bucket: date, exclude_id: int | None = None) -> int:
    query = select(func.count(Note.id)).where(Note.user_id == user_id, Note.scope == scope, Note.date == bucket)
    if exclude_id is not None:
        query = query.where(Note.id != exclude_id)
    return db.session.scalar(query)


def _next_position(user_id: int, scope: str, bucket: date) -> int:
    top = db.session.scalar(
        select(func.max(Note.position)).where(Note.user_id == user_id, Note.scope == scope, Note.date == bucket)
    )
    return 0 if top is None else top + 1


def _ensure_room(user_id: int, scope: str, bucket: date, exclude_id: int | None = None) -> None:
    if _bucket_count(user_id, scope, bucket, exclude_id) >= MAX_PER_BUCKET:
        raise ApiError(NOTE_LIMIT_REACHED)


def list_notes(user, start: date, end: date) -> list[dict]:
    """Post-its de dia no intervalo e post-its de semana cuja semana toca o intervalo."""
    day_notes = db.session.scalars(
        select(Note).where(Note.user_id == user.id, Note.scope == "day", Note.date >= start, Note.date <= end)
    ).all()
    # Segunda-feira candidata: a semana (que começa até 1 dia antes da segunda) toca [start, end].
    week_candidates = db.session.scalars(
        select(Note).where(
            Note.user_id == user.id,
            Note.scope == "week",
            Note.date >= start - timedelta(days=6),
            Note.date <= end + timedelta(days=1),
        )
    ).all()
    week_notes = []
    for note in week_candidates:
        span_start, span_end = week_span(note.date, user.week_start)
        if span_start <= end and span_end >= start:
            week_notes.append(note)
    notes = sorted(day_notes + week_notes, key=lambda n: (n.date, n.position, n.id))
    return [serialize(n) for n in notes]


def create_note(user, data) -> Note:
    bucket = normalize_date(user, data.scope, data.date)
    _ensure_room(user.id, data.scope, bucket)
    now = utc_now()
    note = Note(
        user_id=user.id,
        scope=data.scope,
        date=bucket,
        text=data.text,
        color=data.color or DEFAULT_COLOR,
        stickers=_stickers_json(data.stickers),
        position=_next_position(user.id, data.scope, bucket),
        created_at=now,
        updated_at=now,
    )
    db.session.add(note)
    db.session.commit()
    return note


def update_note(user, note_id: int, changes: dict) -> Note:
    note = get_owned_by(Note, user.id, note_id)
    if "date" in changes:
        bucket = normalize_date(user, note.scope, changes["date"])
        if bucket != note.date:
            _ensure_room(user.id, note.scope, bucket, exclude_id=note.id)
        note.date = bucket
    for field in ("text", "color", "position"):
        if field in changes:
            setattr(note, field, changes[field])
    if "stickers" in changes:
        note.stickers = _stickers_json(changes["stickers"])
    note.updated_at = utc_now()
    db.session.commit()
    return note


def delete_note(user, note_id: int) -> None:
    note = get_owned_by(Note, user.id, note_id)
    db.session.delete(note)
    db.session.commit()
