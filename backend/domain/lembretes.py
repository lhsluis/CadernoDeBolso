"""Lembretes por push: cálculo do instante de aviso (puro, sem banco).

Regras:
- Atividade com horário: "at" (na hora), "10m", "30m", "1h", "1d" (um dia antes, mesmo horário).
- Atividade sem horário: "day8" (no dia às 8h), "eve20" (na véspera às 20h).
- Até MAX_LEADS lembretes por atividade. Em série, cada ocorrência segue as próprias exceções.
- Os horários são locais do usuário (fuso IANA). O instante final é sempre UTC.
- Ocorrência cancelada ou concluída não avisa. Ocorrência movida avisa no novo horário.

next_fire() devolve só o PRÓXIMO aviso depois de `after`: não expande a série inteira.
"""

import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from domain.recurrence import Rule, is_occurrence, occurrences_between

MAX_LEADS = 2
TIMED_OFFSETS: dict[str, timedelta] = {
    "at": timedelta(0),
    "10m": timedelta(minutes=10),
    "30m": timedelta(minutes=30),
    "1h": timedelta(hours=1),
    "1d": timedelta(days=1),
}
ALLDAY_LEADS = ("day8", "eve20")
ALL_LEADS = tuple(TIMED_OFFSETS) + ALLDAY_LEADS
ALLDAY_MORNING = time(8, 0)
ALLDAY_EVENING = time(20, 0)
WINDOW_DAYS = 400
MAX_WINDOWS = 6  # ~6 anos à frente: série que não tem ocorrência nesse prazo não avisa


@dataclass(frozen=True)
class Exc:
    """Exceção de uma ocorrência de série (só o que interessa aos avisos)."""

    cancelled: bool = False
    done: bool = False
    day: date | None = None  # data efetiva se a ocorrência foi movida
    start_time: str | None = None  # horário próprio ("HH:MM"), None = herda da série


@dataclass(frozen=True)
class Fire:
    occurrence: date  # data original da ocorrência (chave da entrega)
    day: date  # dia efetivo (pode ter sido movido)
    at: datetime  # instante do aviso, UTC com timezone
    start_time: str | None = None  # horário efetivo da ocorrência ("HH:MM"), None = dia inteiro


def parse_timezone(name: object) -> str | None:
    """Valida um nome IANA (ex.: 'America/Sao_Paulo'). Devolve o nome ou None."""
    if not isinstance(name, str) or len(name) > 64:
        return None
    if not re.fullmatch(r"[A-Za-z][A-Za-z_]*(/[A-Za-z0-9_+\-]+)*", name):
        return None
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return None
    return name


def _local_utc(day: date, hhmm: str | time, tz: str) -> datetime:
    """Combina dia e horário LOCAIS no fuso e converte para UTC (trata horário de verão pelo zoneinfo)."""
    if isinstance(hhmm, str):
        hour, minute = (int(part) for part in hhmm.split(":"))
        wall = time(hour, minute)
    else:
        wall = hhmm
    aware = datetime.combine(day, wall, tzinfo=ZoneInfo(tz))
    return aware.astimezone(timezone.utc)


def lead_instant(lead: str, day: date, start_time: str | None, tz: str) -> datetime | None:
    """Instante do aviso para uma ocorrência de dia `day`. None se o aviso não se aplica a este horário."""
    if lead not in ALL_LEADS:
        return None
    if start_time is None:
        if lead == "day8":
            return _local_utc(day, ALLDAY_MORNING, tz)
        if lead == "eve20":
            return _local_utc(day - timedelta(days=1), ALLDAY_EVENING, tz)
        return None
    if lead in ALLDAY_LEADS:
        return None
    if lead == "1d":
        return _local_utc(day - timedelta(days=1), start_time, tz)
    return _local_utc(day, start_time, tz) - TIMED_OFFSETS[lead]


def valid_leads(leads: list[str], has_time: bool) -> str | None:
    """Mensagem de erro ou None. Confere quantidade, repetição e compatibilidade com o horário."""
    if len(leads) > MAX_LEADS:
        return f"Até {MAX_LEADS} lembretes por atividade."
    if len(set(leads)) != len(leads):
        return "Lembretes repetidos."
    allowed = tuple(TIMED_OFFSETS) if has_time else ALLDAY_LEADS
    for lead in leads:
        if lead not in allowed:
            return "Escolha um lembrete compatível com o horário da atividade."
    return None


def _candidate_occurrences(anchor: date, rule: Rule | None, exceptions: dict[date, Exc],
                           start: date, end: date) -> list[date]:
    if rule is None:
        return [anchor] if start <= anchor <= end else []
    found = set(occurrences_between(anchor, rule, start, end))
    # ocorrência movida para dentro da janela, cuja data original está fora dela
    for occ, exc in exceptions.items():
        if exc.day is not None and start <= exc.day <= end and is_occurrence(anchor, rule, occ):
            found.add(occ)
    return sorted(found)


def next_fire(*, anchor: date, rule: Rule | None, start_time: str | None, lead: str, tz: str,
              after: datetime, exceptions: dict[date, Exc] | None = None,
              item_done: bool = False) -> Fire | None:
    """Próximo aviso estritamente depois de `after` (UTC). None se não houver nos próximos anos."""
    exceptions = exceptions or {}
    if item_done and rule is None:
        return None
    if lead not in ALL_LEADS:
        return None
    local_today = after.astimezone(ZoneInfo(tz)).date()
    start = max(anchor, local_today - timedelta(days=2))  # aviso de "um dia antes" cai no dia anterior
    if rule is None:
        windows = [(start, start)]
    else:
        windows = []
        window_start = start
        for _ in range(MAX_WINDOWS):
            if rule.until is not None and window_start > rule.until:
                break
            window_end = window_start + timedelta(days=WINDOW_DAYS)
            windows.append((window_start, window_end))
            window_start = window_end + timedelta(days=1)
    for win_start, win_end in windows:
        best: Fire | None = None
        for occ in _candidate_occurrences(anchor, rule, exceptions, win_start, win_end):
            exc = exceptions.get(occ)
            if exc is not None and (exc.cancelled or exc.done):
                continue
            day = exc.day if exc is not None and exc.day is not None else occ
            eff_start = exc.start_time if exc is not None and exc.start_time is not None else start_time
            at = lead_instant(lead, day, eff_start, tz)
            if at is None or at <= after:
                continue
            if best is None or at < best.at:
                best = Fire(occurrence=occ, day=day, at=at, start_time=eff_start)
        if best is not None:
            return best
    return None


def describe_when(day: date, start_time: str | None) -> str:
    """Texto curto do horário para a notificação (sem o nome da atividade)."""
    if start_time:
        return f"{day.strftime('%d/%m')} às {start_time}"
    return f"{day.strftime('%d/%m')} (dia inteiro)"
