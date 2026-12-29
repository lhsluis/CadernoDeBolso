"""Integração dos lembretes: atividade criada pela API, relógio injetado no agendador, envio simulado e o corpo
cifrado DECIFRADO com a chave do aparelho de teste. Confere dois avisos e o modo de ocultar o título."""

import base64
import json
import os
from datetime import datetime, timezone

import http_ece
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

from services import push_service, reminder_scheduler


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


@pytest.fixture
def aparelho():
    """Par de chaves do navegador de teste: a pública vai na inscrição, a privada decifra o envio."""
    privada = ec.generate_private_key(ec.SECP256R1())
    publica = privada.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    auth = os.urandom(16)
    return {"privada": privada, "p256dh": _b64(publica), "auth": _b64(auth), "auth_raw": auth}


@pytest.fixture
def envios(monkeypatch):
    registro = []

    class _Resp:
        status_code = 201

    def falso_post(url, data=None, headers=None, timeout=None, allow_redirects=True):
        registro.append({"url": url, "corpo": data, "headers": headers, "redirect": allow_redirects})
        return _Resp()

    monkeypatch.setattr(push_service.requests, "post", falso_post)
    return registro


def _decifrar(envio, aparelho) -> dict:
    texto = http_ece.decrypt(envio["corpo"], private_key=aparelho["privada"], auth_secret=aparelho["auth_raw"])
    return json.loads(texto)


def _inscrever(cliente, aparelho):
    resp = cliente.post("/api/v1/push/devices", json={
        "endpoint": "https://fcm.googleapis.com/fcm/send/integracao-1",
        "keys": {"p256dh": aparelho["p256dh"], "auth": aparelho["auth"]},
        "timezone": "America/Sao_Paulo",
        "device_name": "Chrome no Windows",
    })
    assert resp.status_code == 201


def _tick(app, agora):
    with app.app_context():
        return reminder_scheduler.tick("integracao", now=agora)


def test_dois_avisos_chegam_no_horario_pela_api_e_decifram_certo(make_user, app, aparelho, envios):
    ana = make_user("ana@exemplo.com")
    _inscrever(ana, aparelho)
    resp = ana.post("/api/v1/activities", json={"title": "Reunião de equipe", "date": "2027-03-10", "start_time": "14:00"})
    act = resp.get_json()["id"]
    assert ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["1h", "10m"]}).status_code == 200

    _tick(app, datetime(2027, 3, 10, 16, 0, 20, tzinfo=timezone.utc))  # 1 h antes (14:00 em SP = 17:00 UTC)
    assert len(envios) == 1
    primeiro = _decifrar(envios[0], aparelho)
    assert primeiro == {"t": "Reunião de equipe", "b": "10/03 às 14:00", "id": act, "occ": "", "ant": "1h", "dia": "2027-03-10"}

    _tick(app, datetime(2027, 3, 10, 16, 50, 20, tzinfo=timezone.utc))  # 10 min antes
    assert len(envios) == 2
    segundo = _decifrar(envios[1], aparelho)
    assert segundo["ant"] == "10m" and segundo["t"] == "Reunião de equipe"
    assert envios[0]["redirect"] is False and envios[0]["url"].startswith("https://fcm.googleapis.com/")

    _tick(app, datetime(2027, 3, 10, 17, 0, 20, tzinfo=timezone.utc))  # na hora: já não há aviso desta atividade
    assert len(envios) == 2


def test_ocultar_o_titulo_nao_aparece_no_envio_decifrado(make_user, app, aparelho, envios):
    ana = make_user("ana@exemplo.com")
    _inscrever(ana, aparelho)
    assert ana.put("/api/v1/push/settings", json={"hide_content": True}).status_code == 200
    act = ana.post("/api/v1/activities", json={"title": "Consulta sigilosa", "date": "2027-03-10", "start_time": "18:00"}).get_json()["id"]
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]})

    _tick(app, datetime(2027, 3, 10, 21, 0, 20, tzinfo=timezone.utc))  # 18:00 em SP = 21:00 UTC
    assert len(envios) == 1
    oculto = _decifrar(envios[0], aparelho)
    assert oculto["t"] == "Você tem um lembrete"
    assert "Consulta" not in json.dumps(oculto)
    assert oculto["id"] == act and oculto["dia"] == "2027-03-10"
