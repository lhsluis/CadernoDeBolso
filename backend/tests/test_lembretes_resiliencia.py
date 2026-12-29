"""Resiliência do agendador: uma linha com erro não trava as outras, lote com trava renovada, orçamento de tempo,
sem transação aberta durante o envio e repetição de falha transitória sem duplicar o aviso."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from extensions import db
from models import ActivityReminder, PushSubscription, ReminderDelivery
from services import push_service, reminder_scheduler
from tests.test_lembretes_api import AUTH, P256DH, _activity, _sub_body
from tests.test_lembretes_scheduler import Envios, _pointer, _run  # noqa: F401  (fixtures reaproveitadas)


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc)


@pytest.fixture
def ana(make_user):
    client = make_user("ana@exemplo.com")
    assert client.post("/api/v1/push/devices", json=_sub_body()).status_code == 201
    return client


@pytest.fixture
def envios(monkeypatch):
    return Envios(monkeypatch)


def _linha(app, act_id, lead="at"):
    with app.app_context():
        return db.session.scalar(select(ActivityReminder.id).where(ActivityReminder.activity_id == act_id, ActivityReminder.lead == lead))


def test_erro_numa_linha_nao_interrompe_as_outras(ana, app, envios, monkeypatch):
    a = _activity(ana, date="2027-03-10", start_time="14:00", title="Primeira")
    b = _activity(ana, date="2027-03-10", start_time="15:00", title="Segunda")
    ana.put(f"/api/v1/push/activities/{a}/reminders", json={"leads": ["at"]})
    ana.put(f"/api/v1/push/activities/{b}/reminders", json={"leads": ["at"]})
    ruim = _linha(app, a)
    original = reminder_scheduler._processar_linha

    def quebra_a(row_id, *args, **kwargs):
        if row_id == ruim:
            raise RuntimeError("falha simulada")
        return original(row_id, *args, **kwargs)

    monkeypatch.setattr(reminder_scheduler, "_processar_linha", quebra_a)
    counts = _run(app, utc(2027, 3, 10, 18, 0, 30))
    assert counts["erros"] == 1
    assert [item[1]["id"] for item in envios.itens] == [b]  # a segunda foi entregue mesmo com a primeira quebrada
    with app.app_context():
        row = db.session.get(ActivityReminder, ruim)
        assert row.attempts == 1
        # o aviso não muda; a espera vale para a próxima tentativa
        assert row.next_fire_at.replace(tzinfo=timezone.utc) == utc(2027, 3, 10, 17, 0)
        assert row.retry_at.replace(tzinfo=timezone.utc) == utc(2027, 3, 10, 18, 0, 30) + timedelta(seconds=30)


def test_erro_repetido_desiste_depois_do_limite(ana, app, envios, monkeypatch):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    ruim = _linha(app, act)

    def sempre_quebra(row_id, *args, **kwargs):
        if row_id == ruim:
            raise RuntimeError("falha simulada")
        raise AssertionError("não deveria ser chamada")

    monkeypatch.setattr(reminder_scheduler, "_processar_linha", sempre_quebra)
    agora = utc(2027, 3, 10, 17, 0, 30)
    for espera in reminder_scheduler.ERROR_RETRY_WAITS:
        _run(app, agora)
        agora = agora + timedelta(seconds=espera)
    _run(app, agora)  # a última tentativa estoura o limite: a linha volta ao próximo aviso real (nenhum aqui)
    with app.app_context():
        row = db.session.get(ActivityReminder, ruim)
        assert row.attempts == 0 and row.next_fire_at is None


def test_lote_para_quando_perde_a_trava(ana, app, envios, monkeypatch):
    a = _activity(ana, date="2027-03-10", start_time="14:00")
    b = _activity(ana, date="2027-03-10", start_time="14:00", title="Outra")
    ana.put(f"/api/v1/push/activities/{a}/reminders", json={"leads": ["at"]})
    ana.put(f"/api/v1/push/activities/{b}/reminders", json={"leads": ["at"]})
    chamadas = {"n": 0}

    def trava_some_na_segunda_linha(owner, ttl):
        # 1: renovação da volta para a linha A; 2: antes do envio de A; 3: volta para a linha B (perdeu)
        chamadas["n"] += 1
        return chamadas["n"] <= 2

    monkeypatch.setattr(push_service, "lock_renew", trava_some_na_segunda_linha)
    with app.app_context():
        counts = reminder_scheduler.process_due(utc(2027, 3, 10, 17, 0, 30), owner="dono")
    assert counts["sem_trava"] == 1
    assert len(envios.itens) == 1  # só a primeira; a segunda espera o dono certo


def test_orcamento_de_tempo_adia_o_resto(ana, app, envios):
    a = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{a}/reminders", json={"leads": ["at"]})
    with app.app_context():
        counts = reminder_scheduler.process_due(utc(2027, 3, 10, 17, 0, 30), owner=None, deadline=0.0)
    assert envios.itens == [] and counts["adiados"] == 1


def test_nenhuma_transacao_aberta_durante_o_envio(ana, app, monkeypatch):
    a = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{a}/reminders", json={"leads": ["at"]})
    estado = {}

    def envia(aparelho, payload, sleep=None):
        estado["em_transacao"] = db.session().in_transaction()
        return "ok"

    monkeypatch.setattr(push_service, "send_to", envia)
    _run(app, utc(2027, 3, 10, 17, 0, 30))
    assert estado == {"em_transacao": False}


def test_falha_transitoria_repete_sem_duplicar(make_user, app, monkeypatch):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint="https://fcm.googleapis.com/fcm/send/a1"))
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint="https://fcm.googleapis.com/fcm/send/b2"))
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    ids = {}
    with app.app_context():
        ids = {d.endpoint[-2:]: d.id for d in db.session.scalars(select(PushSubscription))}
    enviados = []

    def envia(aparelho, payload, sleep=None):
        enviados.append(aparelho.id)
        if aparelho.id == ids["b2"] and enviados.count(aparelho.id) == 1:
            return "retry"  # só o segundo aparelho falha, na primeira vez
        return "ok"

    monkeypatch.setattr(push_service, "send_to", envia)
    agora = utc(2027, 3, 10, 17, 0, 30)
    _run(app, agora)
    assert enviados == [ids["a1"], ids["b2"]]
    with app.app_context():
        assert db.session.scalar(select(db.func.count()).select_from(ReminderDelivery)) == 1  # só o que deu certo
    _run(app, agora + timedelta(seconds=30))  # próxima volta do agendador
    assert enviados == [ids["a1"], ids["b2"], ids["b2"]]  # o aparelho que já tinha recebido não recebe de novo
    with app.app_context():
        assert db.session.scalar(select(db.func.count()).select_from(ReminderDelivery)) == 2


def test_envio_com_falha_transitoria_do_servico_volta_como_retry(monkeypatch, app):
    class _Resp:
        status_code = 503

    class _Aparelho:
        id = 1
        endpoint = "https://fcm.googleapis.com/fcm/send/x"
        p256dh = P256DH
        auth = AUTH

    monkeypatch.setattr(push_service.requests, "post", lambda *a, **k: _Resp())
    monkeypatch.setattr(push_service, "RETRY_WAITS", (0.0,))
    with app.app_context():
        assert push_service.send_to(_Aparelho(), b"{}", sleep=lambda s: None) == "retry"
