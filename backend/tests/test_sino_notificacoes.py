"""Sino de notificações: funciona sem push, dois avisos viram um item, servidor parado mantém o horário certo,
isolamento entre contas, leitura, cascata, limites e retenção."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from extensions import db
from models import Notificacao, User
from services import notificacao_service, reminder_scheduler
from tests.test_lembretes_api import _activity


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc)


@pytest.fixture
def sem_push(app):
    """Feature de push desligada (sem VAPID_SUBJECT): o sino precisa funcionar mesmo assim."""
    app.config["PUSH_ENABLED"] = False
    return app


def _tick(app, agora):
    with app.app_context():
        return reminder_scheduler.tick("sino-teste", now=agora)


def _itens(client):
    return client.get("/api/v1/notificacoes").get_json()


def test_sino_funciona_sem_push_e_grava_o_fuso_sem_aparelho(make_user, sem_push, app, user_id_of):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00", title="Dentista")
    resp = ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    assert resp.status_code == 200  # sem aparelho e sem push: o Lembrar grava mesmo assim
    with app.app_context():
        assert db.session.get(User, user_id_of("ana@exemplo.com")).reminder_tz == "America/Sao_Paulo"
    _tick(sem_push, utc(2027, 3, 10, 16, 0, 20))
    dados = _itens(ana)
    assert dados["nao_lidas"] == 1 and len(dados["items"]) == 1
    item = dados["items"][0]
    assert item["title"] == "Dentista" and item["day"] == "2027-03-10" and item["start_time"] == "14:00"
    assert item["fire_at"].startswith("2027-03-10T16:00:00") and item["read"] is False


def test_dois_avisos_da_mesma_ocorrencia_ficam_num_item_so(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h", "10m"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 16, 0, 20))
    assert len(_itens(ana)["items"]) == 1
    _tick(sem_push, utc(2027, 3, 10, 16, 50, 20))
    dados = _itens(ana)
    assert len(dados["items"]) == 1  # o segundo aviso não cria outro item
    with app.app_context():
        assert db.session.scalar(select(db.func.count()).select_from(Notificacao)) == 1
        assert db.session.scalar(select(Notificacao.avisos)) == "10m,1h"
    assert dados["nao_lidas"] == 1  # o segundo aviso deixou o item não lido de novo


def test_servidor_parado_entra_no_sino_com_o_horario_certo(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    counts = _tick(sem_push, utc(2027, 3, 10, 19, 0, 0))  # o servidor voltou 3 h depois do aviso
    assert counts["descartados"] == 1
    item = _itens(ana)["items"][0]
    assert item["fire_at"].startswith("2027-03-10T16:00:00")  # o horário do aviso, não o de quando o servidor voltou


def test_leitura_contagem_e_isolamento(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    bia = make_user("bia@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 16, 0, 20))
    item_id = _itens(ana)["items"][0]["id"]
    assert bia.get("/api/v1/notificacoes").get_json()["items"] == []
    assert bia.put(f"/api/v1/notificacoes/{item_id}/lida").status_code == 404  # de outra conta: não existe
    assert bia.delete(f"/api/v1/notificacoes/{item_id}").status_code == 404
    assert ana.get("/api/v1/notificacoes/contagem").get_json() == {"nao_lidas": 1}
    assert ana.put(f"/api/v1/notificacoes/{item_id}/lida").status_code == 204
    assert ana.get("/api/v1/notificacoes/contagem").get_json() == {"nao_lidas": 0}


def test_marcar_todas_limpar_e_apagar_um(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    for titulo, hora in [("Um", "10:00"), ("Dois", "11:00"), ("Três", "12:00")]:
        act = _activity(ana, date="2027-03-10", start_time=hora, title=titulo)
        ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 14, 0, 20))
    assert _itens(ana)["nao_lidas"] == 3
    assert ana.post("/api/v1/notificacoes/marcar-todas-lidas").status_code == 204
    assert _itens(ana)["nao_lidas"] == 0
    primeiro = _itens(ana)["items"][0]["id"]
    assert ana.delete(f"/api/v1/notificacoes/{primeiro}").status_code == 204
    assert len(_itens(ana)["items"]) == 2
    assert ana.delete("/api/v1/notificacoes").status_code == 204
    assert _itens(ana)["items"] == []


def test_lista_pagina_com_cursor(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    for i in range(3):
        act = _activity(ana, date="2027-03-10", start_time=f"{10 + i:02d}:00", title=f"A{i}")
        ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 14, 0, 20))
    primeira = ana.get("/api/v1/notificacoes?limite=2").get_json()
    assert len(primeira["items"]) == 2 and primeira["proximo"] is not None
    segunda = ana.get(f"/api/v1/notificacoes?limite=2&cursor={primeira['proximo']}").get_json()
    assert len(segunda["items"]) == 1 and segunda["proximo"] is None
    assert ana.get("/api/v1/notificacoes?limite=0").status_code == 400
    assert ana.get("/api/v1/notificacoes?cursor=abc").status_code == 400


def test_apagar_a_atividade_apaga_o_item(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 16, 0, 20))
    assert ana.delete(f"/api/v1/activities/{act}").status_code == 204
    assert _itens(ana)["items"] == []


def test_atividade_movida_ou_cancelada_mantem_o_item_sem_quebrar(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00", title="Mudou")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 16, 0, 20))
    ana.patch(f"/api/v1/activities/{act}", json={"date": "2027-03-20"})
    ana.delete(f"/api/v1/activities/{act}/occurrences/2027-03-20")
    item = _itens(ana)["items"][0]
    assert item["day"] == "2027-03-10"  # retrato do momento do aviso: não aponta para outro dia
    assert ana.get("/api/v1/notificacoes").status_code == 200


def test_limite_por_usuario_descarta_os_mais_antigos(make_user, sem_push, app, monkeypatch):
    monkeypatch.setattr(notificacao_service, "LIMITE_POR_USUARIO", 2)
    ana = make_user("ana@exemplo.com")
    for i in range(3):
        act = _activity(ana, date="2027-03-10", start_time=f"{10 + i:02d}:00", title=f"L{i}")
        ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
        _tick(sem_push, utc(2027, 3, 10, 12 + i, 0, 20))  # 10h em SP = 13 UTC; 1 h antes = 12 UTC
    titulos = [i["title"] for i in _itens(ana)["items"]]
    assert len(titulos) == 2 and "L0" not in titulos


def test_retencao_de_30_dias(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 16, 0, 20))
    with app.app_context():
        notificacao_service.limpar_antigas(utc(2027, 3, 10) + timedelta(days=31))
        db.session.commit()
        assert db.session.scalar(select(db.func.count()).select_from(Notificacao)) == 0


def test_lida_por_ocorrencia_marca_o_item_do_toque_no_aviso(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    _tick(sem_push, utc(2027, 3, 10, 16, 0, 20))
    assert ana.post("/api/v1/notificacoes/lida-por-ocorrencia", json={"activity_id": act, "occurrence_date": "2027-03-10"}).status_code == 204
    assert _itens(ana)["nao_lidas"] == 0
    assert ana.post("/api/v1/notificacoes/lida-por-ocorrencia", json={"activity_id": act, "occurrence_date": "data-ruim"}).status_code == 400


def test_cli_processar_com_relogio_informado_cria_o_item(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h"], "timezone": "America/Sao_Paulo"})
    resultado = app.test_cli_runner().invoke(args=["lembretes", "processar", "--agora", "2027-03-10T16:00:20+00:00"])
    assert resultado.exit_code == 0, resultado.output
    assert "sem_push=1" in resultado.output
    assert _itens(ana)["nao_lidas"] == 1


def test_cli_processar_seguido_nao_fica_preso_pela_trava(make_user, sem_push, app):
    ana = make_user("ana@exemplo.com")
    act = _activity(ana, date="2027-03-10", start_time="14:00")
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h", "10m"], "timezone": "America/Sao_Paulo"})
    r1 = app.test_cli_runner().invoke(args=["lembretes", "processar", "--agora", "2027-03-10T16:00:20+00:00"])
    r2 = app.test_cli_runner().invoke(args=["lembretes", "processar", "--agora", "2027-03-10T16:50:20+00:00"])
    assert "sem_push=1" in r1.output and "sem_push=1" in r2.output  # a segunda não encontra a trava ocupada
