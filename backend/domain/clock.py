"""Relógio do projeto. Datetimes gravados são sempre UTC com timezone."""

from datetime import datetime, timezone


def utc_now() -> datetime:
    """Momento atual em UTC, com timezone."""
    return datetime.now(timezone.utc)


def as_utc(value: datetime | None) -> datetime | None:
    """Garante timezone UTC. O SQLite devolve datetimes sem timezone; tratamos como UTC."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
