"""Semana do usuário para os post-its de semana. Função pura: sem Flask e sem banco.

Regra: o post-it de semana guarda a SEGUNDA-FEIRA contida na semana do usuário.
- week_start=0 (semana começa no domingo): a semana vai do domingo ao sábado. Um domingo
  pertence à semana da segunda seguinte (ela é o primeiro dia da semana, e a segunda fica dentro dela).
- week_start=1 (semana começa na segunda): a semana vai da segunda ao domingo. Um domingo
  pertence à semana da segunda anterior.
"""

from datetime import date, timedelta


def week_monday(day: date, week_start: int) -> date:
    """Segunda-feira contida na semana do usuário que contém `day`."""
    if week_start == 0:
        sunday = day - timedelta(days=(day.weekday() + 1) % 7)  # domingo que abre a semana
        return sunday + timedelta(days=1)
    return day - timedelta(days=day.weekday())


def week_span(monday: date, week_start: int) -> tuple[date, date]:
    """Primeiro e último dia da semana do usuário que contém essa segunda-feira."""
    start = monday - timedelta(days=1) if week_start == 0 else monday
    return start, start + timedelta(days=6)
