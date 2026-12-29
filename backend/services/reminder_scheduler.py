"""Agendador dos lembretes por push: uma thread por processo, sem Celery nem Redis.

- A cada PUSH_TICK_SECONDS (30 s) consulta, pelo índice de next_fire_at, os avisos vencidos.
- Só um processo entrega por vez: trava em scheduler_leases. A trava é renovada a cada linha e antes de
  cada envio; se o processo perde a posse (outro assumiu, ou a trava expirou), a volta para na hora.
- Orçamento de tempo por volta (TICK_BUDGET_SECONDS): o que sobrar fica para a próxima volta.
- Isolamento por linha: erro numa linha faz rollback, adia essa linha (30, 60, 120 e 240 s; depois
  desiste do aviso atual) e segue para as outras.
- Entrega registrada antes do envio (ReminderDelivery único): cada aparelho recebe cada aviso no máximo uma vez.
  Falha transitória do serviço de push (rede, 429, 5xx) apaga esse registro e repete na próxima volta
  (30 s), só enquanto o aviso estiver dentro da janela de 15 min. Aparelhos que já tinham recebido não recebem de novo.
  Recusa definitiva (4xx que não seja 404/410) mantém o registro: não repete.
- Nenhuma transação de escrita fica aberta durante o envio (o commit da entrega vem antes).
- Não expande séries: o próximo aviso de cada lembrete fica calculado em next_fire_at.
"""

import logging
import time
from datetime import timedelta
from typing import NamedTuple

from sqlalchemy import and_, delete, or_, select
from sqlalchemy.exc import IntegrityError

from flask import current_app

from domain.clock import as_utc, utc_now
from domain.lembretes import Fire
from extensions import db
from models import Activity, ActivityReminder, Category, PushSubscription, ReminderDelivery, User
from services import notificacao_service, push_service

log = logging.getLogger("caderno.lembretes")
LEASE_TTL = timedelta(seconds=120)
BATCH = 200
TICK_BUDGET_SECONDS = 25.0  # a volta não começa envio novo depois disso (um envio em curso pode levar até ~20 s)
ERROR_RETRY_WAITS = (30, 60, 120, 240)  # erro inesperado na linha: espera crescente e no máximo 4 repetições
HISTORY = timedelta(days=30)  # registros de entrega mantidos por este prazo


class _SemTrava(Exception):
    """Este processo perdeu a trava: a volta para sem tocar nas linhas restantes."""


class _Aparelho(NamedTuple):
    """Cópia dos dados do aparelho: o envio não depende de objeto ORM (e não abre transação)."""

    id: int
    endpoint: str
    p256dh: str
    auth: str


def _fora_do_orcamento(deadline: float | None) -> bool:
    return deadline is not None and time.monotonic() >= deadline


def _cor_da_atividade(activity) -> str:
    if activity.color:
        return activity.color
    if activity.category_id:
        cor = db.session.scalar(select(Category.color).where(Category.id == activity.category_id))
        if cor:
            return cor
    return notificacao_service.PADRAO_COR


def _processar_linha(row_id: int, now, owner: str | None, deadline: float | None) -> str:
    row = db.session.get(ActivityReminder, row_id)
    if row is None:
        return "ausentes"
    pointer = as_utc(row.next_fire_at)
    if pointer is None or pointer > now:
        return "reagendados"  # mudou depois da seleção: outra volta trata
    activity = db.session.get(Activity, row.activity_id)
    user = db.session.get(User, row.user_id)
    if activity is None:
        db.session.delete(row)
        db.session.commit()
        return "descartados"
    if user is None or user.reminder_tz is None:
        push_service.set_pointer(row, None)
        db.session.commit()
        return "descartados"
    lead = row.lead
    activity_id = activity.id
    excs = push_service.exceptions_of(activity)
    # O aviso que venceu é o do próprio ponteiro (não o próximo, mesmo que o servidor tenha ficado parado).
    candidate = push_service.next_for(activity, lead, user.reminder_tz, pointer - timedelta(seconds=1), excs)
    if candidate is None:
        push_service.set_pointer(row, None)
        row.attempts = 0
        db.session.commit()
        return "descartados"
    if candidate.at > now:
        push_service.set_pointer(row, candidate)
        row.attempts = 0
        db.session.commit()
        return "reagendados"

    # Sino: o aviso venceu. Vale com ou sem push, e também depois de o servidor ter ficado parado.
    if row.sino_em is None or as_utc(row.sino_em) != candidate.at:
        notificacao_service.registrar(
            user.id, activity, candidate.occurrence, lead, candidate.at, candidate.day,
            candidate.start_time, _cor_da_atividade(activity), now,
        )
        row.sino_em = candidate.at  # repetições do push não recriam o item (nem o que o usuário apagou)
    db.session.commit()
    atrasado = candidate.at < now - push_service.GRACE
    aparelhos = []
    if current_app.config["PUSH_ENABLED"] and not atrasado:
        aparelhos = [
            _Aparelho(d.id, d.endpoint, d.p256dh, d.auth)
            for d in db.session.scalars(
                select(PushSubscription).where(PushSubscription.user_id == user.id).order_by(PushSubscription.id)
            )
        ]
    if not aparelhos:
        following = push_service.next_for(activity, lead, user.reminder_tz, candidate.at, excs)
        push_service.set_pointer(row, following)
        row.attempts = 0
        db.session.commit()
        return "descartados" if atrasado else "sem_push"

    payload = push_service.build_payload(user, activity, candidate, lead)
    pendente = False
    for aparelho in aparelhos:
        if owner is not None and not push_service.lock_renew(owner, LEASE_TTL):
            raise _SemTrava()
        if _fora_do_orcamento(deadline):
            pendente = True
            break
        registro = ReminderDelivery(
            subscription_id=aparelho.id,
            activity_id=activity_id,
            occurrence_date=candidate.occurrence,
            lead=lead,
            created_at=now,
        )
        db.session.add(registro)
        try:
            db.session.commit()  # fecha a transação ANTES do envio: nada fica bloqueado durante a rede
        except IntegrityError:
            db.session.rollback()  # já entregue para este aparelho nesta ocorrência
            continue
        resultado = push_service.send_to(aparelho, payload)
        if resultado == "gone":
            db.session.execute(delete(PushSubscription).where(PushSubscription.id == aparelho.id))
            db.session.commit()
        elif resultado == "retry":
            db.session.execute(
                delete(ReminderDelivery).where(
                    ReminderDelivery.subscription_id == aparelho.id,
                    ReminderDelivery.activity_id == activity_id,
                    ReminderDelivery.occurrence_date == candidate.occurrence,
                    ReminderDelivery.lead == lead,
                )
            )
            db.session.commit()
            pendente = True

    row = db.session.get(ActivityReminder, row_id)
    if row is None:
        return "ausentes"
    if pendente:
        # Repete na próxima volta, enquanto o aviso estiver na janela de 15 min. O ponteiro fica no próprio aviso.
        push_service.set_pointer(row, candidate)
        row.attempts = 0
        db.session.commit()
        return "repetir"
    following = push_service.next_for(activity, lead, user.reminder_tz, candidate.at, excs)
    push_service.set_pointer(row, following)
    row.attempts = 0
    db.session.commit()
    return "entregues"


def _adiar_por_erro(row_id: int, now) -> None:
    """Erro inesperado na linha: espera crescente pela próxima tentativa. O aviso (next_fire_at) não muda.
    Depois do limite, desiste SÓ do aviso atual: registra o item no sino (se ainda não foi) e agenda a próxima
    ocorrência da série, que não é desligada."""
    try:
        row = db.session.get(ActivityReminder, row_id)
        if row is None:
            return
        row.attempts = (row.attempts or 0) + 1
        if row.attempts <= len(ERROR_RETRY_WAITS):
            row.retry_at = now + timedelta(seconds=ERROR_RETRY_WAITS[row.attempts - 1])
            db.session.commit()
            return
        log.error("aviso descartado após %s falhas seguidas", row.attempts)
        aviso = as_utc(row.next_fire_at)
        activity = db.session.get(Activity, row.activity_id)
        user = db.session.get(User, row.user_id)
        if activity is not None and user is not None and user.reminder_tz and aviso is not None:
            excs = push_service.exceptions_of(activity)
            atual = push_service.next_for(activity, row.lead, user.reminder_tz, aviso - timedelta(seconds=1), excs)
            if atual is not None and atual.at == aviso and (row.sino_em is None or as_utc(row.sino_em) != aviso):
                notificacao_service.registrar(
                    user.id, activity, atual.occurrence, row.lead, atual.at, atual.day,
                    atual.start_time, _cor_da_atividade(activity), now,
                )
                row.sino_em = aviso
            following = push_service.next_for(activity, row.lead, user.reminder_tz, aviso, excs)
            push_service.set_pointer(row, following)
        else:
            push_service.set_pointer(row, None)
        row.attempts = 0
        db.session.commit()
    except Exception:  # noqa: BLE001 - não pode derrubar a volta
        db.session.rollback()
        log.error("não foi possível adiar uma linha com erro")


def process_due(now=None, owner: str | None = None, deadline: float | None = None) -> dict:
    """Trata os avisos vencidos. Devolve contagens. owner: confere a trava; deadline: limite (time.monotonic)."""
    now = now or utc_now()
    counts = {"entregues": 0, "sem_push": 0, "descartados": 0, "reagendados": 0, "repetir": 0,
              "erros": 0, "adiados": 0, "sem_trava": 0, "ausentes": 0}
    ids = list(
        db.session.scalars(
            select(ActivityReminder.id)
            .where(
                ActivityReminder.next_fire_at.is_not(None),
                or_(
                    and_(ActivityReminder.retry_at.is_(None), ActivityReminder.next_fire_at <= now),
                    ActivityReminder.retry_at <= now,
                ),
            )
            .order_by(ActivityReminder.next_fire_at)
            .limit(BATCH)
        )
    )
    for row_id in ids:
        if _fora_do_orcamento(deadline):
            counts["adiados"] += 1
            break
        try:
            if owner is not None and not push_service.lock_renew(owner, LEASE_TTL):
                raise _SemTrava()
            counts[_processar_linha(row_id, now, owner, deadline)] += 1
        except _SemTrava:
            db.session.rollback()
            counts["sem_trava"] += 1
            break
        except Exception as exc:  # noqa: BLE001 - uma linha com erro não para as outras
            db.session.rollback()
            counts["erros"] += 1
            log.error("falha ao processar um lembrete (%s)", type(exc).__name__)
            _adiar_por_erro(row_id, now)
    return counts


def cleanup(now=None) -> None:
    now = now or utc_now()
    db.session.execute(delete(ReminderDelivery).where(ReminderDelivery.created_at < now - HISTORY))
    notificacao_service.limpar_antigas(now)
    db.session.commit()


def tick(owner: str, now=None) -> dict | None:
    """Uma volta do agendador. Devolve None se outro processo tem a trava."""
    now = now or utc_now()
    if not push_service.lock_update(owner, utc_now(), LEASE_TTL):
        return None
    counts = process_due(now, owner=owner, deadline=time.monotonic() + TICK_BUDGET_SECONDS)
    cleanup(now)
    return counts


class ReminderScheduler:
    """Thread daemon com parada elegante (atexit e stop()). Iniciada só pelo servidor (gunicorn ou servir_dev)."""

    def __init__(self, app, interval: int) -> None:
        import atexit
        import os
        import threading
        import uuid

        self.app = app
        self.interval = max(15, min(int(interval), 120))
        self.owner = f"{os.getpid()}-{uuid.uuid4().hex[:8]}"
        self._stop = threading.Event()
        self._thread = None
        self._threading = threading
        self._atexit = atexit

    def start(self) -> None:
        self._thread = self._threading.Thread(target=self._run, name="lembretes-agendador", daemon=True)
        self._thread.start()
        self._atexit.register(self.stop)
        log.info("agendador de lembretes iniciado (a cada %s s)", self.interval)

    def _run(self) -> None:
        while not self._stop.is_set():
            with self.app.app_context():
                try:
                    tick(self.owner)
                except Exception as exc:  # noqa: BLE001 - a thread não pode morrer; sem conteúdo no log
                    db.session.rollback()
                    log.error("falha no agendador de lembretes (%s)", type(exc).__name__)
            self._stop.wait(self.interval)

    def stop(self) -> None:
        if self._stop.is_set():
            return
        self._stop.set()
        if self._thread is not None and self._thread is not self._threading.current_thread():
            self._thread.join(timeout=5)
        try:
            with self.app.app_context():
                push_service.unlock(self.owner)
        except Exception:  # noqa: BLE001 - encerrando: a trava expira sozinha
            pass


def start_scheduler(app) -> ReminderScheduler | None:
    """Liga o agendador (sino de notificações, com ou sem push). Chamado só pelo servidor, nunca nos testes."""
    if not (app.config["LEMBRETES_ENABLED"] and app.config["PUSH_SCHEDULER"]) or app.config["TESTING"]:
        return None
    if app.config["PUSH_ENABLED"]:
        with app.app_context():
            push_service.public_key()  # cria a chave VAPID no boot (em VAPID_KEY_FILE, dentro do volume do banco)
    scheduler = ReminderScheduler(app, app.config["PUSH_TICK_SECONDS"])
    scheduler.start()
    return scheduler
