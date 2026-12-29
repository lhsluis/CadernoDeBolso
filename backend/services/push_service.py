"""Lembretes por push (Web Push, RFC 8291 cifragem e RFC 8292 VAPID).

- Chaves VAPID: variável VAPID_PRIVATE_KEY (PEM) ou arquivo VAPID_KEY_FILE (gerado uma vez, permissão 0600).
  Perder a chave faz os aparelhos inscritos deixarem de receber: é preciso reinscrever. Entre no backup.
- Endpoint vem do navegador: só https, só hosts de serviços de push conhecidos (PUSH_ALLOWED_HOSTS),
  sem porta fora do padrão, sem IP literal. O POST não segue redirecionamento e tem tempo limite.
- Conteúdo nunca vai para log: só códigos de resposta e ids.
"""

import base64
import json
import logging
import re
from datetime import timedelta
from ipaddress import ip_address
from pathlib import Path
from urllib.parse import urlsplit

import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from flask import current_app
from py_vapid import Vapid
from pywebpush import WebPusher
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError

from domain.clock import utc_now
from domain.lembretes import MAX_LEADS, Exc, Fire, describe_when, next_fire, parse_timezone, valid_leads
from domain.recurrence import Rule
from errors import PUSH_DEVICE_LIMIT, PUSH_UNAVAILABLE, VALIDATION_ERROR, ApiError
from extensions import db
from models import Activity, ActivityException, ActivityReminder, PushSubscription, SchedulerLease, User
from services.ownership import get_owned_by

push_log = logging.getLogger("caderno.lembretes")
GRACE = timedelta(minutes=15)  # atraso máximo: aviso mais antigo que isso é descartado
LOCK_NAME = "lembretes"
PUSH_TTL_SECONDS = 3600
VAPID_JWT_HOURS = 12
SEND_TIMEOUT = (3, 6)  # (conexão, leitura) em segundos: teto por tentativa
SEND_ATTEMPTS = 2  # dentro de uma volta, um aparelho recebe no máximo duas tentativas
RETRY_WAITS = (1.0,)
_BASE64URL = re.compile(r"^[A-Za-z0-9_\-]+$")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")
_EPHEMERAL: dict[int, Vapid] = {}
_KEY_CACHE: dict[str, Vapid] = {}


def enabled() -> bool:
    return bool(current_app.config.get("PUSH_ENABLED"))


def require_enabled() -> None:
    if not enabled():
        raise ApiError(PUSH_UNAVAILABLE)


# --- Chaves VAPID -----------------------------------------------------------------


def _pem_new() -> bytes:
    key = ec.generate_private_key(ec.SECP256R1())
    return key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )


def _load_vapid() -> Vapid:
    cfg = current_app.config
    inline = (cfg.get("VAPID_PRIVATE_KEY") or "").strip()
    if inline:
        pem = inline.replace("\\n", "\n")
        cache_key = "env:" + str(hash(pem))
        if cache_key not in _KEY_CACHE:
            _KEY_CACHE[cache_key] = Vapid.from_pem(pem.encode("utf-8"))
        return _KEY_CACHE[cache_key]
    path_raw = cfg.get("VAPID_KEY_FILE") or ""
    if path_raw == ":memory:":  # só testes: chave efêmera, uma por aplicação
        app_id = id(current_app._get_current_object())
        if app_id not in _EPHEMERAL:
            _EPHEMERAL[app_id] = Vapid.from_pem(_pem_new())
        return _EPHEMERAL[app_id]
    path = Path(path_raw)
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with open(path, "xb") as handle:
                handle.write(_pem_new())
        except FileExistsError:
            pass  # outro processo criou primeiro
        try:
            path.chmod(0o600)  # no Windows o efeito é limitado: a pasta de dados deve ser privada
        except OSError:
            push_log.warning("não foi possível restringir a permissão da chave VAPID")
        push_log.warning("chave VAPID gerada em %s; inclua-a no backup", path.name)
    cache_key = f"file:{path}:{path.stat().st_mtime_ns}"
    if cache_key not in _KEY_CACHE:
        _KEY_CACHE[cache_key] = Vapid.from_pem(path.read_bytes())
    return _KEY_CACHE[cache_key]


def public_key() -> str:
    """Chave pública em base64url (ponto não comprimido, 65 bytes), para PushManager.subscribe."""
    raw = _load_vapid().public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


# --- Validação de entrada ---------------------------------------------------------


def validate_endpoint(raw: object) -> str:
    error = ApiError(VALIDATION_ERROR, fields={"endpoint": "Endereço de aparelho inválido."})
    if not isinstance(raw, str) or len(raw) > 1024:
        raise error
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError:
        raise error from None
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or not host or parts.username or parts.password or port not in (None, 443):
        raise error
    try:
        ip_address(host)
    except ValueError:
        pass  # nome de domínio: segue para a lista de hosts
    else:
        raise error  # IP literal: nunca
    allowed = [h.lower() for h in current_app.config["PUSH_ALLOWED_HOSTS"]]
    if not any(host == item or host.endswith("." + item) for item in allowed):
        raise error
    return raw


def endpoint_mark(endpoint: str) -> str:
    """Marca curta e não reversível do endereço (SHA-256, 12 caracteres): o front reconhece "este aparelho"."""
    import hashlib

    return hashlib.sha256(endpoint.encode("utf-8")).hexdigest()[:12]


def _clean_device_name(raw: object) -> str:
    if not isinstance(raw, str):
        return "Aparelho"
    name = _CONTROL.sub("", raw).strip()[:80]
    return name or "Aparelho"


# --- Aparelhos (inscrições) --------------------------------------------------------


def list_devices(user_id: int) -> list[PushSubscription]:
    return list(
        db.session.scalars(
            select(PushSubscription).where(PushSubscription.user_id == user_id).order_by(PushSubscription.id)
        )
    )


def register_device(user: User, *, endpoint: object, p256dh: object, auth: object, timezone: object,
                    device_name: object) -> PushSubscription:
    """Inscreve (ou reinscreve) o aparelho. Se o endpoint já existia de OUTRA conta, passa para esta:
    o aparelho nunca entrega lembrete da conta anterior."""
    require_enabled()
    url = validate_endpoint(endpoint)
    if not (isinstance(p256dh, str) and _BASE64URL.match(p256dh) and 40 <= len(p256dh) <= 255):
        raise ApiError(VALIDATION_ERROR, fields={"keys": "Chave do aparelho inválida."})
    if not (isinstance(auth, str) and _BASE64URL.match(auth) and 10 <= len(auth) <= 64):
        raise ApiError(VALIDATION_ERROR, fields={"keys": "Chave do aparelho inválida."})
    tz = parse_timezone(timezone)
    if tz is None:
        raise ApiError(VALIDATION_ERROR, fields={"timezone": "Fuso horário inválido."})

    existing = db.session.scalar(select(PushSubscription).where(PushSubscription.endpoint == url))
    if existing is None:
        count = db.session.scalar(
            select(func.count(PushSubscription.id)).where(PushSubscription.user_id == user.id)
        )
        if count >= current_app.config["PUSH_MAX_DEVICES"]:
            raise ApiError(PUSH_DEVICE_LIMIT)
        existing = PushSubscription(user_id=user.id, endpoint=url, created_at=utc_now())
        db.session.add(existing)
    existing.user_id = user.id
    existing.p256dh = p256dh
    existing.auth = auth
    existing.device_name = _clean_device_name(device_name)
    existing.updated_at = utc_now()
    user.reminder_tz = tz
    db.session.commit()
    refresh_user(user)
    return existing


def remove_device(user_id: int, device_id: int) -> None:
    device = db.session.scalar(
        select(PushSubscription).where(PushSubscription.id == device_id, PushSubscription.user_id == user_id)
    )
    if device is None:
        raise ApiError(VALIDATION_ERROR, fields={"id": "Aparelho não encontrado."})
    db.session.delete(device)
    db.session.commit()


def remove_endpoint(user_id: int, endpoint: object) -> None:
    """Logout: remove só o aparelho deste navegador (se o endpoint for desta conta). Idempotente."""
    if not isinstance(endpoint, str) or len(endpoint) > 1024:
        return
    db.session.execute(
        delete(PushSubscription).where(PushSubscription.user_id == user_id, PushSubscription.endpoint == endpoint)
    )
    db.session.commit()


def forget_devices(user_id: int) -> None:
    """Senha redefinida ou trocada: apaga os aparelhos desta conta. Não faz commit (o chamador faz)."""
    db.session.execute(delete(PushSubscription).where(PushSubscription.user_id == user_id))


# --- Lembretes das atividades -------------------------------------------------------


def get_leads(user_id: int, activity_id: int) -> list[str]:
    rows = db.session.scalars(
        select(ActivityReminder.lead)
        .where(ActivityReminder.activity_id == activity_id, ActivityReminder.user_id == user_id)
        .order_by(ActivityReminder.id)
    )
    return list(rows)


def set_leads(user: User, activity_id: int, leads: list[str], timezone: str | None = None) -> list[str]:
    """Grava os avisos da atividade (vale com ou sem push). O fuso do navegador é gravado aqui também."""
    activity = get_owned_by(Activity, user.id, activity_id)
    if timezone is not None:
        tz = parse_timezone(timezone)
        if tz is None:
            raise ApiError(VALIDATION_ERROR, fields={"timezone": "Fuso horário inválido."})
        user.reminder_tz = tz
    message = valid_leads(leads, has_time=activity.start_time is not None)
    if message:
        raise ApiError(VALIDATION_ERROR, message, fields={"leads": message})
    current = {row.lead: row for row in db.session.scalars(
        select(ActivityReminder).where(ActivityReminder.activity_id == activity.id))}
    for lead, row in current.items():
        if lead not in leads:
            db.session.delete(row)
    for lead in leads:
        if lead not in current:
            db.session.add(ActivityReminder(activity_id=activity.id, user_id=user.id, lead=lead))
    refresh_activity(user, activity)
    db.session.commit()
    return get_leads(user.id, activity.id)


def _rule_of(activity: Activity) -> Rule | None:
    if activity.freq is None:
        return None
    weekdays = tuple(int(part) for part in activity.weekdays.split(",") if part != "")
    return Rule(freq=activity.freq, interval=activity.interval, weekdays=weekdays, until=activity.until)


def exceptions_of(activity: Activity) -> dict:
    if activity.freq is None:
        return {}
    rows = db.session.scalars(select(ActivityException).where(ActivityException.activity_id == activity.id))
    return {
        row.occurrence_date: Exc(
            cancelled=bool(row.cancelled),
            done=row.done_at is not None,
            day=row.date,
            start_time=row.start_time,
        )
        for row in rows
    }


def next_for(activity: Activity, lead: str, tz: str, after, excs: dict) -> Fire | None:
    return next_fire(
        anchor=activity.date,
        rule=_rule_of(activity),
        start_time=activity.start_time,
        lead=lead,
        tz=tz,
        after=after,
        exceptions=excs,
        item_done=activity.done_at is not None,
    )


def set_pointer(row: ActivityReminder, fire: Fire | None) -> None:
    row.next_fire_at = fire.at if fire else None
    row.next_occurrence = fire.occurrence if fire else None
    row.retry_at = None  # um aviso novo (ou nenhum) não herda a repetição do anterior


def refresh_activity(user: User, activity: Activity, now=None) -> None:
    """Recalcula o próximo aviso de cada lembrete da atividade (depois de editar, mover, concluir ou cancelar).
    Não faz commit: quem chama confirma. Lembretes que deixaram de caber no horário são apagados."""
    now = now or utc_now()
    rows = list(db.session.scalars(select(ActivityReminder).where(ActivityReminder.activity_id == activity.id)))
    if not rows:
        return
    has_time = activity.start_time is not None
    tz = user.reminder_tz
    excs = exceptions_of(activity) if tz else {}
    for row in rows:
        if valid_leads([row.lead], has_time=has_time) is not None:
            db.session.delete(row)
            continue
        if tz is None:
            set_pointer(row, None)
            continue
        set_pointer(row, next_for(activity, row.lead, tz, now, excs))


def after_change(user: User, activity: Activity) -> None:
    """Chamado pelas rotas depois de editar, mover, concluir ou cancelar. Confirma a recontagem dos avisos."""
    refresh_activity(user, activity)
    db.session.commit()


def refresh_user(user: User, now=None) -> None:
    """Recalcula todos os lembretes do usuário (ex.: quando o fuso muda ao inscrever um aparelho)."""
    activities = db.session.scalars(
        select(Activity).join(ActivityReminder, ActivityReminder.activity_id == Activity.id)
        .where(ActivityReminder.user_id == user.id).distinct()
    )
    for activity in activities:
        refresh_activity(user, activity, now)
    db.session.commit()


# --- Mensagem e envio ----------------------------------------------------------------


def build_payload(user: User, activity: Activity, fire: Fire, lead: str) -> bytes:
    """JSON cifrado no envio. Com 'ocultar conteúdo', o título vira texto genérico (sem título nem horário)."""
    # "occ": ocorrência original de série ("" para item): o caderno precisa dela para achar o item na tela.
    occ = fire.occurrence.isoformat() if activity.freq is not None else ""
    if user.reminder_hide_content:
        body = {"t": "Você tem um lembrete", "b": "", "id": activity.id, "occ": occ, "ant": lead, "dia": fire.day.isoformat()}
    else:
        body = {
            "t": activity.title,
            "b": describe_when(fire.day, fire.start_time),
            "id": activity.id,
            "occ": occ,
            "ant": lead,
            "dia": fire.day.isoformat(),
        }
    return json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _vapid_headers(endpoint: str) -> dict:
    parts = urlsplit(endpoint)
    audience = f"{parts.scheme}://{parts.hostname}"
    claims = {
        "aud": audience,
        "sub": current_app.config["VAPID_SUBJECT"],
        "exp": int(utc_now().timestamp()) + VAPID_JWT_HOURS * 3600,
    }
    return dict(_load_vapid().sign(claims))


def _post_once(device: PushSubscription, payload: bytes) -> int:
    """Uma tentativa de envio. Devolve o status HTTP. Sem redirecionamento e com tempo limite."""
    info = {"endpoint": device.endpoint, "keys": {"p256dh": device.p256dh, "auth": device.auth}}
    encoded = WebPusher(info).encode(payload, "aes128gcm")
    headers = {
        "TTL": str(PUSH_TTL_SECONDS),
        "Urgency": "normal",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
    }
    headers.update(_vapid_headers(device.endpoint))
    response = requests.post(
        device.endpoint,
        data=encoded["body"],
        headers=headers,
        timeout=SEND_TIMEOUT,
        allow_redirects=False,
    )
    return response.status_code


def send_to(device, payload: bytes, sleep=None) -> str:
    """Envia com repetição limitada. Devolve 'ok'; 'gone' (apagar o aparelho); 'retry' (falha transitória:
    o chamador repete dentro da janela de 15 min); 'failed' (recusa definitiva, não repete)."""
    import time as _time

    pause = sleep or _time.sleep
    for attempt in range(SEND_ATTEMPTS):
        try:
            status = _post_once(device, payload)
        except requests.RequestException:
            status = 0  # rede ou tempo limite: repete
        except Exception:  # noqa: BLE001 - falha de cifragem ou de chave: não repete
            push_log.error("falha ao preparar o envio (aparelho %s)", device.id)
            return "failed"
        if 200 <= status < 300:
            return "ok"
        if status in (404, 410):
            push_log.info("aparelho %s removido pelo serviço de push (%s)", device.id, status)
            return "gone"
        if status == 0 or status == 429 or status >= 500:
            if attempt < SEND_ATTEMPTS - 1:
                pause(RETRY_WAITS[min(attempt, len(RETRY_WAITS) - 1)])
            continue
        push_log.warning("serviço de push recusou o envio (aparelho %s, status %s)", device.id, status)
        return "failed"
    push_log.warning("envio sem sucesso após %s tentativas (aparelho %s)", SEND_ATTEMPTS, device.id)
    return "retry"


def send_test(user: User) -> dict:
    """Envia um aviso de teste para os aparelhos do usuário. Não grava entrega."""
    require_enabled()
    sent = failed = 0
    payload = json.dumps(
        {"t": "Teste de lembrete", "b": "Os lembretes deste aparelho estão funcionando.", "id": 0, "occ": "", "dia": ""},
        ensure_ascii=False, separators=(",", ":"),
    ).encode("utf-8")
    for device in list_devices(user.id):
        outcome = send_to(device, payload)
        if outcome == "gone":
            db.session.delete(device)
            db.session.commit()
        if outcome == "ok":
            sent += 1
        else:
            failed += 1
    return {"enviados": sent, "falhas": failed}


def set_hide_content(user: User, hide: bool) -> None:
    user.reminder_hide_content = bool(hide)
    db.session.commit()


def public_settings(user: User) -> dict:
    return {
        "lembretes_enabled": bool(current_app.config["LEMBRETES_ENABLED"]),
        "enabled": enabled(),
        "public_key": public_key() if enabled() else None,
        "hide_content": bool(user.reminder_hide_content),
        "max_devices": current_app.config["PUSH_MAX_DEVICES"],
        "max_leads": MAX_LEADS,
    }


def lock_renew(owner: str, ttl: timedelta = timedelta(seconds=120)) -> bool:
    """Renova a trava se este processo ainda é o dono. Chamado antes de cada envio. Falso = perdeu a vez."""
    result = db.session.execute(
        update(SchedulerLease)
        .where(SchedulerLease.name == LOCK_NAME, SchedulerLease.owner == owner)
        .values(expires_at=utc_now() + ttl)
        .execution_options(synchronize_session=False)
    )
    db.session.commit()
    return result.rowcount == 1


def lock_update(owner: str, now, ttl: timedelta) -> bool:
    """Trava única no banco (tabela scheduler_leases). Devolve True se este processo ficou com a vez."""
    exists = db.session.get(SchedulerLease, LOCK_NAME)
    if exists is None:
        try:
            db.session.add(SchedulerLease(name=LOCK_NAME))
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
    result = db.session.execute(
        update(SchedulerLease)
        .where(
            SchedulerLease.name == LOCK_NAME,
            (SchedulerLease.owner == owner) | SchedulerLease.expires_at.is_(None)
            | (SchedulerLease.expires_at < now),
        )
        .values(owner=owner, expires_at=now + ttl)
        .execution_options(synchronize_session=False)
    )
    db.session.commit()
    return result.rowcount == 1


def unlock(owner: str) -> None:
    db.session.execute(
        update(SchedulerLease)
        .where(SchedulerLease.name == LOCK_NAME, SchedulerLease.owner == owner)
        .values(owner=None, expires_at=None)
        .execution_options(synchronize_session=False)
    )
    db.session.commit()
