"""Regras de repetição do caderno. Funções puras: sem Flask, sem banco e sem rede.

Convenções:
- Datas são `datetime.date`. Semana começa no domingo; weekday 0=domingo ... 6=sábado.
- A ocorrência é calculada a partir da data âncora (a data da série), nunca do
  ocorrência anterior, então o dia original é preservado (31/01 -> 28/02 -> 31/03).
- Dia que não existe no mês (31 em abril, 29/02 em ano comum) cai no último dia do mês.
- `until` é inclusivo. Nada é gravado em massa: tudo sai na leitura.
- `occurrences_between` pula direto para o intervalo pedido, sem percorrer a série desde o início.
"""

from __future__ import annotations

import calendar
from dataclasses import dataclass
from datetime import date, timedelta

FREQS = ("daily", "weekly", "monthly", "yearly")
MAX_INTERVAL = 52


@dataclass(frozen=True)
class Rule:
    """Repetição de uma série. weekdays só vale para weekly; vazio = dia da semana da âncora."""

    freq: str
    interval: int = 1
    weekdays: tuple[int, ...] = ()
    until: date | None = None


def sunday_index(day: date) -> int:
    """0 = domingo ... 6 = sábado."""
    return (day.weekday() + 1) % 7


def week_start(day: date) -> date:
    """Domingo da semana de `day`."""
    return day - timedelta(days=sunday_index(day))


def clamp_day(year: int, month: int, day: int) -> date:
    """Dia `day` do mês, ou o último dia do mês se ele não tiver tantos dias."""
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def effective_weekdays(rule: Rule, anchor: date) -> list[int]:
    """Dias da semana usados pela série, ordenados, sem repetição."""
    if rule.weekdays:
        return sorted(set(rule.weekdays))
    return [sunday_index(anchor)]


def is_occurrence(anchor: date, rule: Rule | None, day: date) -> bool:
    """A data `day` é uma ocorrência da série? Sem regra, só a própria âncora."""
    if rule is None:
        return day == anchor
    if day < anchor or (rule.until is not None and day > rule.until):
        return False
    n = rule.interval
    if rule.freq == "daily":
        return (day - anchor).days % n == 0
    if rule.freq == "weekly":
        weeks = (week_start(day) - week_start(anchor)).days // 7
        return weeks % n == 0 and sunday_index(day) in effective_weekdays(rule, anchor)
    if rule.freq == "monthly":
        months = (day.year - anchor.year) * 12 + (day.month - anchor.month)
        return months % n == 0 and day == clamp_day(day.year, day.month, anchor.day)
    if rule.freq == "yearly":
        years = day.year - anchor.year
        return years % n == 0 and day == clamp_day(day.year, anchor.month, anchor.day)
    raise ValueError(f"freq desconhecida: {rule.freq}")


def occurrences_between(anchor: date, rule: Rule | None, start: date, end: date) -> list[date]:
    """Ocorrências da série entre start e end (inclusive), em ordem. Salta direto para o intervalo."""
    if rule is None:
        return [anchor] if start <= anchor <= end else []
    lo = max(start, anchor)
    hi = min(end, rule.until) if rule.until is not None else end
    if lo > hi:
        return []
    n = rule.interval

    if rule.freq == "daily":
        first = -((anchor - lo).days // n)  # ceil((lo - anchor) / n) sem float
        k = max(0, first)
        day = anchor + timedelta(days=k * n)
        out: list[date] = []
        while day <= hi:
            if day >= lo:
                out.append(day)
            day += timedelta(days=n)
        return out

    if rule.freq == "weekly":
        weekdays = effective_weekdays(rule, anchor)
        base = week_start(anchor)
        w_lo = (week_start(lo) - base).days // 7
        w_hi = (week_start(hi) - base).days // 7
        first_w = -(-w_lo // n) * n  # primeira semana múltiplo de n que não é antes de w_lo
        out = []
        w = first_w
        while w <= w_hi:
            sunday = base + timedelta(days=7 * w)
            for idx in weekdays:
                day = sunday + timedelta(days=idx)
                if lo <= day <= hi:
                    out.append(day)
            w += n
        return sorted(out)

    if rule.freq == "monthly":
        a_idx = anchor.year * 12 + anchor.month - 1
        lo_idx = lo.year * 12 + lo.month - 1
        hi_idx = hi.year * 12 + hi.month - 1
        k = -(-max(0, lo_idx - a_idx) // n)
        out = []
        idx = a_idx + k * n
        while idx <= hi_idx:
            year, month = divmod(idx, 12)
            day = clamp_day(year, month + 1, anchor.day)
            if lo <= day <= hi:
                out.append(day)
            idx += n
        return out

    if rule.freq == "yearly":
        k = -(-max(0, lo.year - anchor.year) // n)
        out = []
        year = anchor.year + k * n
        while year <= hi.year:
            day = clamp_day(year, anchor.month, anchor.day)
            if lo <= day <= hi:
                out.append(day)
            year += n
        return out

    raise ValueError(f"freq desconhecida: {rule.freq}")
