"""Regras puras de repetição: sem app, sem banco."""

import time
from datetime import date, timedelta

from domain.recurrence import Rule, is_occurrence, occurrences_between


def test_monthly_on_31st_clamps_to_short_months_and_keeps_original_day():
    got = occurrences_between(date(2026, 1, 31), Rule("monthly"), date(2026, 1, 1), date(2026, 4, 30))

    assert got == [date(2026, 1, 31), date(2026, 2, 28), date(2026, 3, 31), date(2026, 4, 30)]


def test_yearly_feb_29_falls_on_feb_28_in_common_years_and_back_in_leap_years():
    got = occurrences_between(date(2024, 2, 29), Rule("yearly"), date(2025, 1, 1), date(2028, 12, 31))

    assert got == [date(2025, 2, 28), date(2026, 2, 28), date(2027, 2, 28), date(2028, 2, 29)]


def test_daily_crosses_year_boundary():
    got = occurrences_between(date(2026, 12, 30), Rule("daily"), date(2027, 1, 1), date(2027, 1, 2))

    assert got == [date(2027, 1, 1), date(2027, 1, 2)]


def test_weekly_interval_two_with_several_weekdays():
    # 2026-01-05 é segunda. Semanas 0, 2, 4...; dias seg (1), qua (3), sex (5).
    got = occurrences_between(date(2026, 1, 5), Rule("weekly", 2, (1, 3, 5)), date(2026, 1, 1), date(2026, 2, 6))

    assert got == [
        date(2026, 1, 5), date(2026, 1, 7), date(2026, 1, 9),
        date(2026, 1, 19), date(2026, 1, 21), date(2026, 1, 23),
        date(2026, 2, 2), date(2026, 2, 4), date(2026, 2, 6),
    ]


def test_weekly_first_occurrence_is_first_marked_day_not_before_anchor():
    # âncora numa quarta (3); dias marcados: segunda (1) e sexta (5). Primeira: sexta da mesma semana.
    rule = Rule("weekly", 1, (1, 5))
    got = occurrences_between(date(2026, 1, 7), rule, date(2026, 1, 1), date(2026, 1, 10))

    assert got == [date(2026, 1, 9)]
    assert not is_occurrence(date(2026, 1, 7), rule, date(2026, 1, 5))


def test_weekly_without_weekdays_uses_anchor_weekday():
    got = occurrences_between(date(2026, 1, 1), Rule("weekly"), date(2026, 1, 1), date(2026, 1, 20))

    assert got == [date(2026, 1, 1), date(2026, 1, 8), date(2026, 1, 15)]


def test_until_is_inclusive():
    rule = Rule("daily", until=date(2026, 1, 3))
    got = occurrences_between(date(2026, 1, 1), rule, date(2026, 1, 1), date(2026, 1, 10))

    assert got == [date(2026, 1, 1), date(2026, 1, 2), date(2026, 1, 3)]
    assert is_occurrence(date(2026, 1, 1), rule, date(2026, 1, 3))
    assert not is_occurrence(date(2026, 1, 1), rule, date(2026, 1, 4))


def test_daily_started_twenty_years_ago_jumps_to_window():
    anchor = date(2006, 1, 1)
    start = date(2026, 6, 1)
    began = time.perf_counter()
    got = occurrences_between(anchor, Rule("daily"), start, start + timedelta(days=29))
    elapsed = time.perf_counter() - began

    assert len(got) == 30
    assert got[0] == start
    assert elapsed < 0.5  # não percorre os ~7300 dias desde a âncora


def test_occurrences_between_agrees_with_is_occurrence_on_a_grid():
    rules = [
        Rule("daily", 3),
        Rule("weekly", 2, (0, 2, 6)),
        Rule("monthly", 2),
        Rule("yearly", 1),
        Rule("monthly", 1, until=date(2027, 3, 1)),
    ]
    for anchor in (date(2026, 1, 31), date(2024, 2, 29), date(2026, 12, 29)):
        for rule in rules:
            window_start, window_end = date(2025, 1, 1), date(2028, 12, 31)
            listed = occurrences_between(anchor, rule, window_start, window_end)
            day = window_start
            brute = []
            while day <= window_end:
                if is_occurrence(anchor, rule, day):
                    brute.append(day)
                day += timedelta(days=1)
            assert listed == brute, (anchor, rule)


def test_non_repeating_is_only_the_anchor():
    assert occurrences_between(date(2026, 5, 5), None, date(2026, 5, 1), date(2026, 5, 31)) == [date(2026, 5, 5)]
    assert is_occurrence(date(2026, 5, 5), None, date(2026, 5, 5))
    assert not is_occurrence(date(2026, 5, 5), None, date(2026, 5, 6))
