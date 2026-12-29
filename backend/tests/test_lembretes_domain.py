"""Cálculo dos avisos (puro): instante, fuso, horário de verão, série, exceções e atraso."""

from datetime import date, datetime, timezone

from domain.lembretes import Exc, lead_instant, next_fire, parse_timezone, valid_leads
from domain.recurrence import Rule

SP = "America/Sao_Paulo"  # UTC-3 fixo (sem horário de verão desde 2019)
NY = "America/New_York"  # tem horário de verão


def utc(*args) -> datetime:
    return datetime(*args, tzinfo=timezone.utc)


def test_na_hora_e_antecedencias_com_horario():
    dia = date(2026, 6, 10)
    assert lead_instant("at", dia, "14:00", SP) == utc(2026, 6, 10, 17, 0)
    assert lead_instant("10m", dia, "14:00", SP) == utc(2026, 6, 10, 16, 50)
    assert lead_instant("30m", dia, "14:00", SP) == utc(2026, 6, 10, 16, 30)
    assert lead_instant("1h", dia, "14:00", SP) == utc(2026, 6, 10, 16, 0)
    # um dia antes, mesmo horário local
    assert lead_instant("1d", dia, "14:00", SP) == utc(2026, 6, 9, 17, 0)


def test_sem_horario_dia_8h_e_vespera_20h():
    dia = date(2026, 6, 10)
    assert lead_instant("day8", dia, None, SP) == utc(2026, 6, 10, 11, 0)
    assert lead_instant("eve20", dia, None, SP) == utc(2026, 6, 9, 23, 0)
    # tipo não se aplica: horário x dia inteiro
    assert lead_instant("1h", dia, None, SP) is None
    assert lead_instant("day8", dia, "09:00", SP) is None


def test_horario_de_verao_muda_o_instante_utc():
    # Nova York: em janeiro é UTC-5, em julho UTC-4. O mesmo horário local vira outro UTC.
    assert lead_instant("at", date(2026, 1, 15), "09:00", NY) == utc(2026, 1, 15, 14, 0)
    assert lead_instant("at", date(2026, 7, 15), "09:00", NY) == utc(2026, 7, 15, 13, 0)


def test_fuso_do_usuario_nao_e_o_do_servidor():
    # O mesmo horário local, em fusos diferentes, dá instantes diferentes (nunca o fuso do container).
    dia = date(2026, 3, 3)
    sp = lead_instant("at", dia, "08:00", SP)
    lisboa = lead_instant("at", dia, "08:00", "Europe/Lisbon")
    assert sp != lisboa
    assert sp.hour == 11 and lisboa.hour == 8


def test_proximo_aviso_e_estritamente_depois_de_after():
    anchor = date(2026, 6, 10)
    fire = next_fire(anchor=anchor, rule=None, start_time="14:00", lead="30m", tz=SP,
                     after=utc(2026, 6, 10, 16, 30))  # exatamente no instante: não vale
    assert fire is None
    fire = next_fire(anchor=anchor, rule=None, start_time="14:00", lead="30m", tz=SP,
                     after=utc(2026, 6, 10, 16, 29))
    assert fire is not None and fire.at == utc(2026, 6, 10, 16, 30)
    assert fire.occurrence == anchor and fire.day == anchor and fire.start_time == "14:00"


def test_item_concluido_nao_avisa():
    fire = next_fire(anchor=date(2026, 6, 10), rule=None, start_time="14:00", lead="at", tz=SP,
                     after=utc(2026, 6, 10, 0, 0), item_done=True)
    assert fire is None


def test_serie_diaria_pega_a_proxima_ocorrencia():
    rule = Rule(freq="daily")
    fire = next_fire(anchor=date(2026, 6, 1), rule=rule, start_time="08:00", lead="at", tz=SP,
                     after=utc(2026, 6, 3, 11, 30))  # 08:00 de 3/6 em SP = 11:00 UTC já passou
    assert fire.occurrence == date(2026, 6, 4)
    assert fire.at == utc(2026, 6, 4, 11, 0)


def test_serie_respeita_until():
    rule = Rule(freq="daily", until=date(2026, 6, 5))
    assert next_fire(anchor=date(2026, 6, 1), rule=rule, start_time="08:00", lead="at", tz=SP,
                     after=utc(2026, 6, 5, 12, 0)) is None


def test_serie_cancelada_e_concluida_sao_puladas():
    rule = Rule(freq="daily")
    exc = {
        date(2026, 6, 4): Exc(cancelled=True),
        date(2026, 6, 5): Exc(done=True),
    }
    fire = next_fire(anchor=date(2026, 6, 1), rule=rule, start_time="08:00", lead="at", tz=SP,
                     after=utc(2026, 6, 3, 12, 0), exceptions=exc)
    assert fire.occurrence == date(2026, 6, 6)


def test_ocorrencia_movida_avisa_no_novo_horario():
    rule = Rule(freq="weekly", weekdays=(3,))  # quarta-feira
    anchor = date(2026, 6, 3)
    exc = {date(2026, 6, 10): Exc(day=date(2026, 6, 11), start_time="19:00")}
    fire = next_fire(anchor=anchor, rule=rule, start_time="08:00", lead="at", tz=SP,
                     after=utc(2026, 6, 9, 12, 0), exceptions=exc)
    assert fire.occurrence == date(2026, 6, 10)
    assert fire.day == date(2026, 6, 11)
    assert fire.at == utc(2026, 6, 11, 22, 0)  # 19:00 em SP


def test_ocorrencia_movida_para_fora_da_data_original_ainda_avisa():
    rule = Rule(freq="weekly", weekdays=(3,))
    anchor = date(2026, 6, 3)
    # a ocorrência de 10/6 foi movida para 20/6 (uma sábado), sem horário próprio
    exc = {date(2026, 6, 10): Exc(day=date(2026, 6, 20))}
    fire = next_fire(anchor=anchor, rule=rule, start_time=None, lead="day8", tz=SP,
                     after=utc(2026, 6, 18, 0, 0), exceptions=exc)
    assert fire.occurrence == date(2026, 6, 10)
    assert fire.day == date(2026, 6, 20)
    assert fire.at == utc(2026, 6, 20, 11, 0)  # 08:00 de SP


def test_aviso_um_dia_antes_cai_no_dia_anterior_mesmo_com_after_no_dia():
    # o aviso de "um dia antes" de uma atividade de amanhã cai hoje; a busca não pode perdê-lo
    fire = next_fire(anchor=date(2026, 6, 11), rule=None, start_time="07:00", lead="1d", tz=SP,
                     after=utc(2026, 6, 10, 6, 0))
    assert fire is not None and fire.at == utc(2026, 6, 10, 10, 0)


def test_series_mensal_ou_anual_acha_a_proxima_dentro_da_janela_longa():
    rule = Rule(freq="yearly")
    fire = next_fire(anchor=date(2020, 2, 29), rule=rule, start_time=None, lead="day8", tz=SP,
                     after=utc(2026, 1, 1, 0, 0))
    assert fire is not None and fire.occurrence.year >= 2026


def test_fuso_valido_e_invalido():
    assert parse_timezone("America/Sao_Paulo") == "America/Sao_Paulo"
    assert parse_timezone("Europe/Lisbon") == "Europe/Lisbon"
    assert parse_timezone("../../etc/passwd") is None
    assert parse_timezone("Mars/Olympus") is None
    assert parse_timezone("") is None
    assert parse_timezone(None) is None
    assert parse_timezone("x" * 70) is None


def test_validacao_de_quantidade_repeticao_e_tipo():
    assert valid_leads([], has_time=True) is None
    assert valid_leads(["at", "1h"], has_time=True) is None
    assert valid_leads(["at", "1h", "1d"], has_time=True) is not None  # mais de dois
    assert valid_leads(["at", "at"], has_time=True) is not None  # repetido
    assert valid_leads(["day8"], has_time=True) is not None  # dia inteiro com horário
    assert valid_leads(["at"], has_time=False) is not None  # horário sem horário
    assert valid_leads(["eve20", "day8"], has_time=False) is None
    assert valid_leads(["lixo"], has_time=True) is not None
