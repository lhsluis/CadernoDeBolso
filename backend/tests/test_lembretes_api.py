"""API dos lembretes por push: isolamento, SSRF, limites, fuso, logout, senha e envio simulado (sem rede)."""

import pytest
from sqlalchemy import select

from extensions import db
from models import PushSubscription, User
from services import auth_service, push_service

import base64

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123"


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


# chave de aparelho válida (ponto P-256 real) e segredo de 16 bytes: o envio cifra de verdade
P256DH = _b64url(
    ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
)
AUTH = _b64url(b"0123456789abcdef")


def _sub_body(endpoint=ENDPOINT, tz="America/Sao_Paulo", name="Chrome no Windows"):
    return {"endpoint": endpoint, "keys": {"p256dh": P256DH, "auth": AUTH}, "timezone": tz,
            "device_name": name}


def _activity(client, **extra):
    body = {"title": "Dentista", "date": "2027-03-10", "start_time": "14:00"}
    body.update(extra)
    resp = client.post("/api/v1/activities", json=body)
    assert resp.status_code == 201, resp.get_json()
    return resp.get_json()["id"]


def _count(model) -> int:
    return db.session.scalar(select(db.func.count()).select_from(model))


def test_config_informa_chave_publica_e_configuracao(make_user):
    client = make_user("ana@exemplo.com")
    body = client.get("/api/v1/push/config").get_json()
    assert body["enabled"] is True
    assert body["hide_content"] is False
    assert body["max_devices"] == 10
    assert len(body["public_key"]) == 87  # ponto não comprimido em base64url, sem preenchimento


def test_sem_configuracao_a_funcao_some(make_user, app):
    client = make_user("ana@exemplo.com")
    app.config["PUSH_ENABLED"] = False
    body = client.get("/api/v1/push/config").get_json()
    assert body["enabled"] is False and body["public_key"] is None
    resp = client.post("/api/v1/push/devices", json=_sub_body())
    assert resp.status_code == 503
    assert resp.get_json()["error"]["code"] == "PUSH_UNAVAILABLE"


def test_inscricao_valida_grava_fuso_do_usuario(make_user, app, user_id_of):
    client = make_user("ana@exemplo.com")
    resp = client.post("/api/v1/push/devices", json=_sub_body())
    assert resp.status_code == 201
    devices = client.get("/api/v1/push/devices").get_json()
    assert [d["device_name"] for d in devices] == ["Chrome no Windows"]
    with app.app_context():
        user = db.session.get(User, user_id_of("ana@exemplo.com"))
        assert user.reminder_tz == "America/Sao_Paulo"
        stored = db.session.scalar(select(PushSubscription))
        assert stored.endpoint == ENDPOINT  # o endereço fica no banco, nunca em log
        assert stored.user_id == user.id


@pytest.mark.parametrize("endpoint", [
    "http://fcm.googleapis.com/fcm/send/x",  # sem TLS
    "https://evil.example.com/x",  # host fora da lista
    "https://169.254.169.254/latest/meta-data",  # IP literal (metadados de nuvem)
    "https://127.0.0.1/x",
    "https://fcm.googleapis.com:8443/x",  # porta fora do padrão
    "https://usuario:senha@fcm.googleapis.com/x",  # credenciais no endereço
    "https://fcm.googleapis.com.evil.com/x",  # sufixo enganoso
    "https://xfcm.googleapis.com/x",  # sufixo parcial
    "https://localhost/x",
    "file:///etc/passwd",
    "https://fcm.googleapis.com/" + "x" * 1100,  # longo demais
])
def test_endereco_de_push_fora_da_lista_e_recusado(make_user, endpoint):
    client = make_user("ana@exemplo.com")
    resp = client.post("/api/v1/push/devices", json=_sub_body(endpoint=endpoint))
    assert resp.status_code == 400, endpoint
    assert resp.get_json()["error"]["code"] == "VALIDATION_ERROR"


def test_fuso_e_chaves_invalidos_sao_recusados(make_user):
    client = make_user("ana@exemplo.com")
    assert client.post("/api/v1/push/devices", json=_sub_body(tz="Mars/Olympus")).status_code == 400
    assert client.post("/api/v1/push/devices", json=_sub_body(tz="../../etc")).status_code == 400
    bad = _sub_body()
    bad["keys"] = {"p256dh": "curto", "auth": AUTH}
    assert client.post("/api/v1/push/devices", json=bad).status_code == 400
    extra = _sub_body()
    extra["admin"] = True  # campo desconhecido
    assert client.post("/api/v1/push/devices", json=extra).status_code == 400


def test_limite_de_aparelhos_por_conta(make_user):
    client = make_user("ana@exemplo.com")
    for i in range(10):
        assert client.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}{i}")).status_code == 201
    resp = client.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}99"))
    assert resp.status_code == 409
    assert resp.get_json()["error"]["code"] == "PUSH_DEVICE_LIMIT"
    # o mesmo aparelho pode ser reinscrito sem contar de novo
    assert client.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}3")).status_code == 201


def test_isolamento_entre_contas_no_mesmo_aparelho(make_user, app, user_id_of):
    ana = make_user("ana@exemplo.com")
    bia = make_user("bia@exemplo.com")
    assert ana.post("/api/v1/push/devices", json=_sub_body()).status_code == 201
    # a Bia entra no mesmo navegador (mesmo endpoint): o aparelho passa para ela, nunca fica com a Ana
    assert bia.post("/api/v1/push/devices", json=_sub_body(tz="Europe/Lisbon")).status_code == 201
    assert ana.get("/api/v1/push/devices").get_json() == []
    assert len(bia.get("/api/v1/push/devices").get_json()) == 1
    with app.app_context():
        assert _count(PushSubscription) == 1
        assert db.session.get(User, user_id_of("ana@exemplo.com")).reminder_tz == "America/Sao_Paulo"


def test_apagar_aparelho_de_outra_conta_e_recusado(make_user):
    ana = make_user("ana@exemplo.com")
    bia = make_user("bia@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body())
    device_id = ana.get("/api/v1/push/devices").get_json()[0]["id"]
    assert bia.delete(f"/api/v1/push/devices/{device_id}").status_code == 400
    assert ana.delete(f"/api/v1/push/devices/{device_id}").status_code == 204
    assert ana.get("/api/v1/push/devices").get_json() == []


def test_sair_remove_so_o_aparelho_deste_navegador(make_user):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}1"))
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}2"))
    assert ana.post("/api/v1/push/unsubscribe", json={"endpoint": f"{ENDPOINT}1"}).status_code == 204
    assert ana.post("/api/v1/push/unsubscribe", json={"endpoint": f"{ENDPOINT}1"}).status_code == 204  # idempotente
    assert len(ana.get("/api/v1/push/devices").get_json()) == 1
    # logout com o endereço do aparelho deste navegador
    assert ana.post("/api/v1/auth/logout", json={"endpoint": f"{ENDPOINT}2"}).status_code == 204
    other = make_user("bia@exemplo.com")
    assert other.get("/api/v1/push/devices").get_json() == []


def test_redefinir_senha_remove_os_aparelhos(make_user, app, user_id_of):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body())
    with app.app_context():
        user = db.session.get(User, user_id_of("ana@exemplo.com"))
        auth_service.reset_password_by_admin(user)
        assert _count(PushSubscription) == 0


def test_lembretes_da_atividade_e_validacao(make_user):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body())
    timed = _activity(ana)
    resp = ana.put(f"/api/v1/push/activities/{timed}/reminders", json={"leads": ["1h", "10m"]})
    assert resp.status_code == 200
    assert resp.get_json()["leads"] == ["1h", "10m"]
    assert ana.get(f"/api/v1/push/activities/{timed}/reminders").get_json()["leads"] == ["1h", "10m"]
    # mais de dois, repetido, ou tipo que não cabe no horário
    assert ana.put(f"/api/v1/push/activities/{timed}/reminders", json={"leads": ["at", "10m", "1d"]}).status_code == 400
    assert ana.put(f"/api/v1/push/activities/{timed}/reminders", json={"leads": ["at", "at"]}).status_code == 400
    assert ana.put(f"/api/v1/push/activities/{timed}/reminders", json={"leads": ["day8"]}).status_code == 400
    allday = _activity(ana, start_time=None)
    assert ana.put(f"/api/v1/push/activities/{allday}/reminders", json={"leads": ["at"]}).status_code == 400
    assert ana.put(f"/api/v1/push/activities/{allday}/reminders", json={"leads": ["day8", "eve20"]}).status_code == 200
    # nenhum lembrete = limpa
    assert ana.put(f"/api/v1/push/activities/{timed}/reminders", json={"leads": []}).get_json()["leads"] == []


def test_lembrete_some_quando_o_horario_some(make_user):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body())
    act = _activity(ana)
    ana.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["30m"]})
    ana.patch(f"/api/v1/activities/{act}", json={"start_time": None})
    assert ana.get(f"/api/v1/push/activities/{act}/reminders").get_json()["leads"] == []


def test_atividade_de_outra_conta_nao_aparece(make_user):
    ana = make_user("ana@exemplo.com")
    bia = make_user("bia@exemplo.com")
    act = _activity(ana)
    assert bia.get(f"/api/v1/push/activities/{act}/reminders").status_code == 404
    assert bia.put(f"/api/v1/push/activities/{act}/reminders", json={"leads": ["at"]}).status_code == 404


def test_ocultar_conteudo_e_salvo_na_conta(make_user):
    ana = make_user("ana@exemplo.com")
    assert ana.put("/api/v1/push/settings", json={"hide_content": True}).status_code == 200
    assert ana.get("/api/v1/push/config").get_json()["hide_content"] is True


class _Resposta:
    def __init__(self, status):
        self.status_code = status


def test_teste_envia_so_para_os_aparelhos_da_conta(make_user, monkeypatch):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}1"))
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}2"))
    chamadas = []

    def falso_post(url, data=None, headers=None, timeout=None, allow_redirects=True):
        chamadas.append({"url": url, "timeout": timeout, "redirect": allow_redirects, "headers": headers})
        return _Resposta(201)

    monkeypatch.setattr(push_service.requests, "post", falso_post)
    resp = ana.post("/api/v1/push/test")
    assert resp.status_code == 200
    assert resp.get_json() == {"enviados": 2, "falhas": 0}
    assert all(c["redirect"] is False and c["timeout"] for c in chamadas)
    assert all(c["headers"]["Content-Encoding"] == "aes128gcm" for c in chamadas)
    assert all(c["headers"]["Authorization"].startswith("vapid ") for c in chamadas)


def test_410_apaga_o_aparelho_e_500_repete_com_limite(make_user, monkeypatch):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}gone"))
    ana.post("/api/v1/push/devices", json=_sub_body(endpoint=f"{ENDPOINT}broken"))
    tentativas = {"gone": 0, "broken": 0}

    def falso_post(url, data=None, headers=None, timeout=None, allow_redirects=True):
        if url.endswith("gone"):
            tentativas["gone"] += 1
            return _Resposta(410)
        tentativas["broken"] += 1
        return _Resposta(500)

    monkeypatch.setattr(push_service.requests, "post", falso_post)
    monkeypatch.setattr(push_service, "RETRY_WAITS", (0.0, 0.0))
    resp = ana.post("/api/v1/push/test")
    assert resp.get_json() == {"enviados": 0, "falhas": 2}
    assert tentativas == {"gone": 1, "broken": push_service.SEND_ATTEMPTS}
    devices = ana.get("/api/v1/push/devices").get_json()
    assert [d["id"] for d in devices] and len(devices) == 1  # o 410 saiu, o 500 continua


def test_teste_tem_limite_de_taxa(make_user, monkeypatch):
    ana = make_user("ana@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body())
    monkeypatch.setattr(push_service.requests, "post", lambda *a, **k: _Resposta(201))
    from extensions import limiter

    limiter.enabled = True  # os testes desligam o limite; aqui ele volta só para este caso
    try:
        codes = [ana.post("/api/v1/push/test").status_code for _ in range(8)]
    finally:
        limiter.enabled = False
    assert 429 in codes


def test_outros_usuarios_nao_veem_o_teste_de_ninguem(make_user, monkeypatch):
    ana = make_user("ana@exemplo.com")
    bia = make_user("bia@exemplo.com")
    ana.post("/api/v1/push/devices", json=_sub_body())
    monkeypatch.setattr(push_service.requests, "post", lambda *a, **k: _Resposta(201))
    assert bia.post("/api/v1/push/test").get_json() == {"enviados": 0, "falhas": 0}
