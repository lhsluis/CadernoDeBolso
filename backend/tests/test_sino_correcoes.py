"""Correções do sino e dos lembretes (revisão): aviso original preservado em falha, desistência sem perder a série,
sino sem recriar item apagado, ordenação por (fire_at, id) com cursor composto."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from extensions import db
from models import ActivityReminder, Notificacao, PushSubscription
from services import push_service, reminder_scheduler
from tests.test_lembretes_api import _activity, _sub_body
from tests.test_lembretes_scheduler import Envios


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc)


def _tick(app, agora):
    with app.app_context():
        return reminder_scheduler.tick("correcao-teste", now=agora)


def _linha(app, act_id):
    with app.app_context():
        return db.session.scalar(select(ActivityReminder).where(ActivityReminder.activity_id == act_id))


def _itens(client):
    return client.get("/api/v1/notificacoes?limite=50").get_json()["items"]


@pytest.fixture
def sem_push(app):
    app.config["PUSH_ENABLED"] = False
    return app


@pytest.fixture
def ana(make_user, app):
    c = make_user("ana@exemplo.com")
    assert c.post("/api/v1/push/devices", json=_sub_body()).status_code == 201
    return c


# --- item 2: a falha grava a próxima tentativa separada do aviso ------------------------------------

def test_falha_nao_perde_o_aviso_original(ana, app, monkeypatch):
    act = _activity(ana, date="2027-03-10", start_time="14:00", title="Aviso preservado")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    aviso = utc(2027, 3, 10, 16, 0)
    row_id = _linha(app, act).id
    original = reminder_scheduler._processar_linha
    falhou = {"uma": True}

    def quebra_uma_vez(rid, *a, **k):
        if rid == row_id and falhou["uma"]:
            falhou["uma"] = False
            raise RuntimeError("falha simulada")
        return original(rid, *a, **k)

    monkeypatch.setattr(reminder_scheduler, "_processar_linha", quebra_uma_vez)
    _tick(app, utc(2027, 3, 10, 16, 0, 20))  # falha
    with app.app_context():
        row = db.session.get(ActivityReminder, row_id)
        assert row.next_fire_at.replace(tzinfo=timezone.utc) == aviso  # o aviso continua o do horário certo
        assert row.retry_at.replace(tzinfo=timezone.utc) == utc(2027, 3, 10, 16, 0, 20) + timedelta(seconds=30)
    _tick(app, utc(2027, 3, 10, 16, 0, 55))  # na repetição, o aviso original ainda é o que entra no sino
    item = _itens(ana)[0]
    assert item["fire_at"].startswith("2027-03-10T16:00:00")


# --- item 3: desistir só do aviso atual, sem desligar a série -------------------------------------

def test_desistencia_descarta_so_o_aviso_e_agenda_a_proxima(make_user, sem_push, app, monkeypatch):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00", title="Serie", recurrence={"freq": "daily"})
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    row_id = _linha(app, act).id

    def sempre_quebra(rid, *a, **k):
        if rid == row_id:
            raise RuntimeError("falha simulada")
        return original(rid, *a, **k)

    original = reminder_scheduler._processar_linha
    monkeypatch.setattr(reminder_scheduler, "_processar_linha", sempre_quebra)
    agora = utc(2027, 3, 10, 16, 0, 20)
    for _ in range(10):
        _tick(app, agora)
        with app.app_context():
            row = db.session.get(ActivityReminder, row_id)
            if row.attempts == 0 and row.next_fire_at.replace(tzinfo=timezone.utc) > utc(2027, 3, 10, 16, 0, 20):
                break
            agora = row.retry_at.replace(tzinfo=timezone.utc) + timedelta(seconds=1)
    with app.app_context():
        row = db.session.get(ActivityReminder, row_id)
        # a série segue: o próximo aviso é o do dia seguinte, não "nenhum"
        assert row.next_fire_at is not None
        assert row.next_fire_at.replace(tzinfo=timezone.utc) == utc(2027, 3, 11, 16, 0)
    # o sino recebeu o aviso que desistimos de entregar pelo erro
    assert any(i["fire_at"].startswith("2027-03-10T16:00:00") for i in _itens(ana))


# --- item 4: item apagado pelo usuário não reaparece na repetição do push -----------------------

def test_item_apagado_nao_reaparece_quando_o_push_repete(make_user, app, monkeypatch):
    ana = make_user("ana@exemplo.com")
    assert ana.post("/api/v1/push/devices", json=_sub_body()).status_code == 201
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    monkeypatch.setattr(push_service, "send_to", lambda aparelho, payload, sleep=None: "retry")
    _tick(app, utc(2027, 3, 10, 16, 0, 20))
    item_id = _itens(ana)[0]["id"]
    assert ana.delete(f"/api/v1/notificacoes/{item_id}").status_code == 204
    _tick(app, utc(2027, 3, 10, 16, 0, 50))  # o push repete
    _tick(app, utc(2027, 3, 10, 16, 1, 20))
    assert _itens(ana) == []


# --- item 5: ordenação por (fire_at, id) e cursor composto ----------------------------------------

def test_item_que_recebe_segundo_aviso_sobe_para_o_lugar_certo(make_user, sem_push, app):
    """A (id menor) tem o 1º aviso em 10/03 17:00 UTC e o 2º em 11/03 16:00 UTC. B (id maior) avisa em 10/03 23:00.
    Depois do 2º aviso de A, o item de A é o mais recente e tem de ser o primeiro da lista."""
    ana = make_user("ana@exemplo.com")
    a = _activity(ana, date="2027-03-11", start_time="14:00", title="A antiga")  # 1 h antes: 11/03 16 UTC; 1 dia: 10/03 17 UTC
    ana.put(f"/api/v1/push/activities/{a}/reminders", json={"leads": ["1d", "1h"], "timezone": "America/Sao_Paulo"})
    b = _activity(ana, date="2027-03-10", start_time="21:00", title="B nova")  # 1 h antes: 10/03 23 UTC
    ana.put(f"/api/v1/push/activities/{b}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 17, 0, 20))   # A (1 dia antes) entra primeiro
    _tick(sem_push, utc(2027, 3, 10, 23, 0, 20))   # B entra depois (id maior)
    _tick(sem_push, utc(2027, 3, 11, 16, 0, 20))   # A ganha o 2º aviso, mais recente
    titulos = [i["title"] for i in _itens(ana)]
    assert titulos == ["A antiga", "B nova"]


def test_cursor_composto_pagina_sem_repetir_nem_perder(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    for i, hora in enumerate(["10:00", "11:00", "12:00"]):
        act = _activity(ana, date="2027-03-10", start_time=hora, title=f"P{i}")
        ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 12, 0, 20))
    _tick(sem_push, utc(2027, 3, 10, 13, 0, 20))
    _tick(sem_push, utc(2027, 3, 10, 14, 0, 20))
    vistos = []
    cursor = None
    for _ in range(5):
        url = "/api/v1/notificacoes?limite=1" + (f"&cursor={cursor}" if cursor else "")
        pagina = ana.get(url).get_json()
        vistos += [i["title"] for i in pagina["items"]]
        cursor = pagina["proximo"]
        if cursor is None:
            break
    assert vistos == ["P2", "P1", "P0"] and len(set(vistos)) == 3
