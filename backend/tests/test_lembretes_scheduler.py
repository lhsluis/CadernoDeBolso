"""Agendador dos lembretes: entrega única, atraso, cancelamento, mudança, duplicidade, trava e cascata.

O envio é simulado (nenhuma chamada a serviço de push real). process_due() recebe o instante atual.
"""

import json
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from extensions import db
from models import ActivityReminder, PushSubscription, ReminderDelivery
from services import push_service, reminder_scheduler
from tests.test_lembretes_api import _activity, _sub_body


def utc(*args) -> datetime:
    return datetime(*args, tzinfo=timezone.utc)


class Envios:
    """Registra o que seria enviado: aparelho e JSON em claro (antes da cifragem)."""

    def __init__(self, monkeypatch, status="ok"):
        self.itens = []
        self.status = status
        monkeypatch.setattr(push_service, "send_to", self._send)

    def _send(self, device, payload, sleep=None):
        self.itens.append((device.id, json.loads(payload)))
        return self.status


@pytest.fixture
def envios(monkeypatch):
    return Envios(monkeypatch)


@pytest.fixture
def ana(make_user, app):
    client = make_user("ana@exemplo.com")
    assert client.post("/api/v1/push/devices", json=_sub_body()).status_code == 201
    return client


def _run(app, now):
    with app.app_context():
        return reminder_scheduler.process_due(now)


def _pointer(app, activity_id):
    with app.app_context():
        row = db.session.scalar(select(ActivityReminder).where(ActivityReminder.activity_id == activity_id))
        return row.next_fire_at.replace(tzinfo=timezone.utc) if row and row.next_fire_at else None


def test_entrega_uma_vez_no_horario_certo(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="14:00")  # 14:00 em SP = 17:00 UTC
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["30m"]})
    assert _pointer(app, act) == utc(2027, 3, 10, 16, 30)
    counts = _run(app, utc(2027, 3, 10, 16, 30, 20))
    assert counts["entregues"] == 1
    assert len(envios.itens) == 1
    assert envios.itens[0][1] == {"t": "Dentista", "b": "10/03 às 14:00", "id": act, "occ": "", "ant": "30m", "dia": "2027-03-10"}
    # mesma volta de novo, ou pouco depois: nada a mais, e o próximo aviso de um item não existe
    _run(app, utc(2027, 3, 10, 16, 31))
    assert len(envios.itens) == 1
    assert _pointer(app, act) is None


def test_entrega_registrada_uma_vez_por_aparelho_e_ocorrencia(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["30m"]})
    _run(app, utc(2027, 3, 10, 16, 31))
    # simula o agendador voltando a ver o mesmo aviso (ex.: falha antes de avançar o ponteiro)
    with app.app_context():
        row = db.session.scalar(select(ActivityReminder).where(ActivityReminder.activity_id == act))
        row.next_fire_at = utc(2027, 3, 10, 16, 30)
        db.session.commit()
    _run(app, utc(2027, 3, 10, 16, 32))
    assert len(envios.itens) == 1
    with app.app_context():
        assert db.session.scalar(select(db.func.count()).select_from(ReminderDelivery)) == 1


def test_atrasado_ate_15_minutos_ainda_entrega(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    _run(app, utc(2027, 3, 10, 17, 10))  # 10 min depois da hora: dentro da tolerância
    assert len(envios.itens) == 1


def test_atrasado_mais_de_15_minutos_e_descartado(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    counts = _run(app, utc(2027, 3, 10, 17, 20))  # 20 min depois: descarta
    assert counts["descartados"] == 1
    assert envios.itens == []
    assert _pointer(app, act) is None


def test_servidor_parado_nao_manda_avalanche(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at", "1h"]})
    _run(app, utc(2027, 3, 12, 0, 0))  # ficou fora dois dias: nada atrasado é entregue
    assert envios.itens == []


def test_concluida_nao_avisa(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    ana.put(f"/api/v1/activities/{act}/done", json={"done": True})
    _run(app, utc(2027, 3, 10, 17, 0, 30))
    assert envios.itens == []


def test_serie_cancelada_pula_so_a_ocorrencia(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="08:00", recurrence={"freq": "daily"})
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    assert _pointer(app, act) == utc(2027, 3, 10, 11, 0)
    assert ana.delete(f"/api/v1/activities/{act}/occurrences/2027-03-10").status_code == 204
    assert _pointer(app, act) == utc(2027, 3, 11, 11, 0)  # o aviso de amanhã continua
    _run(app, utc(2027, 3, 10, 11, 0, 30))
    assert envios.itens == []
    _run(app, utc(2027, 3, 11, 11, 0, 30))
    assert len(envios.itens) == 1
    assert envios.itens[0][1]["dia"] == "2027-03-11"


def test_serie_concluida_na_ocorrencia_nao_avisa_so_ela(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="08:00", recurrence={"freq": "daily"})
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    ana.put(f"/api/v1/activities/{act}/done", json={"done": True, "occurrence_date": "2027-03-10"})
    _run(app, utc(2027, 3, 10, 11, 0, 30))
    assert envios.itens == []
    assert _pointer(app, act) == utc(2027, 3, 11, 11, 0)


def test_movida_avisa_no_novo_horario(ana, app, envios):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    assert ana.patch(f"/api/v1/activities/{act}", json={"date": "2027-03-12"}).status_code == 200
    assert _pointer(app, act) == utc(2027, 3, 12, 17, 0)
    _run(app, utc(2027, 3, 10, 17, 0, 30))  # o horário antigo passou: nada
    assert envios.itens == []
    _run(app, utc(2027, 3, 12, 17, 0, 30))
    assert len(envios.itens) == 1


def test_ocultar_conteudo_troca_o_texto(ana, app, envios):
    ana.put("/api/v1/push/settings", json={"hide_content": True})
    act = _activity(ana, date="2027-03-10", start_time="14:00", title="Consulta sigilosa")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    _run(app, utc(2027, 3, 10, 17, 0, 30))
    assert envios.itens[0][1]["t"] == "Você tem um lembrete"
    assert "Consulta" not in json.dumps(envios.itens[0][1])


def test_envio_ate_o_fim_com_410_apaga_o_aparelho(ana, app, monkeypatch):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})
    envios = Envios(monkeypatch, status="gone")
    _run(app, utc(2027, 3, 10, 17, 0, 30))
    assert len(envios.itens) == 1
    with app.app_context():
        assert db.session.scalar(select(db.func.count()).select_from(PushSubscription)) == 0


def test_sem_aparelho_nao_gera_entrega(make_user, app, envios):
    bia = make_user("bia@exemplo.com")
    act = _activity(bia, date="2027-03-10", start_time="14:00")
    bia.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})  # sem fuso: sem aviso
    assert _pointer(app, act) is None
    _run(app, utc(2027, 3, 10, 17, 0, 30))
    assert envios.itens == []


def test_dois_agendadores_nao_duplicam_a_trava(app):
    now = utc(2027, 1, 1, 12, 0)
    with app.app_context():
        assert push_service.lock_update("processo-a", now, timedelta(seconds=120)) is True
        assert push_service.lock_update("processo-b", now, timedelta(seconds=120)) is False
        assert reminder_scheduler.tick("processo-b", now) is None
        assert reminder_scheduler.tick("processo-a", now) is not None
        # o dono encerra: a outra pode assumir na hora
        push_service.unlock("processo-a")
        assert push_service.lock_update("processo-b", now, timedelta(seconds=120)) is True


def test_trava_expira_se_o_dono_morreu(app):
    now = utc(2027, 1, 1, 12, 0)
    with app.app_context():
        assert push_service.lock_update("morto", now, timedelta(seconds=120)) is True
        later = now + timedelta(seconds=121)
        assert push_service.lock_update("vivo", later, timedelta(seconds=120)) is True


def test_apagar_atividade_apaga_os_avisos(ana, app):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at", "1h"]})
    assert ana.delete(f"/api/v1/activities/{act}").status_code == 204
    with app.app_context():
        assert db.session.scalar(select(db.func.count()).select_from(ActivityReminder)) == 0


def test_limpeza_guarda_30_dias_de_entregas(ana, app):
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    with app.app_context():
        device = db.session.scalar(select(PushSubscription))
        antiga = ReminderDelivery(subscription_id=device.id, activity_id=act, occurrence_date=date(2027, 3, 10),
                                  lead="at", created_at=utc(2026, 1, 1))
        recente = ReminderDelivery(subscription_id=device.id, activity_id=act, occurrence_date=date(2027, 3, 11),
                                   lead="at", created_at=utc(2026, 12, 20))
        db.session.add_all([antiga, recente])
        db.session.commit()
        reminder_scheduler.cleanup(utc(2026, 12, 28))
        assert db.session.scalar(select(db.func.count()).select_from(ReminderDelivery)) == 1


def test_falha_numa_volta_nao_derruba_o_agendador(app, monkeypatch):
    scheduler = reminder_scheduler.ReminderScheduler(app, 15)
    chamadas = []

    def falha(owner, now=None):
        chamadas.append(owner)
        scheduler._stop.set()  # sai do laço logo depois da volta que falhou
        raise RuntimeError("falha simulada")

    monkeypatch.setattr(reminder_scheduler, "tick", falha)
    scheduler._run()  # no mesmo thread: se a exceção escapasse, o teste quebraria aqui
    assert len(chamadas) == 1


def test_agendador_inicia_e_para_sem_deixar_thread(app):
    scheduler = reminder_scheduler.ReminderScheduler(app, 15)
    scheduler.start()
    assert scheduler._thread.is_alive()
    scheduler.stop()
    assert not scheduler._thread.is_alive()
