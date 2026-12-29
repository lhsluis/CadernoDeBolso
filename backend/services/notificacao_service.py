"""Sino de notificações dos lembretes: um item por usuário e ocorrência.

Funciona sem push: o agendador grava aqui quando um aviso vence, com ou sem aparelho inscrito.
Limites: LIMITE_POR_USUARIO itens (os mais antigos saem) e RETENCAO de 30 dias.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, delete, func, or_, select

from domain.clock import as_utc, utc_now
from extensions import db
from models import Notificacao

LIMITE_POR_USUARIO = 200
RETENCAO = timedelta(days=30)
PADRAO_COR = "#a9c5a0"


def registrar(user_id: int, activity, occurrence, lead: str, fire_at, day, start_time, cor: str, now) -> Notificacao:
    """Cria o item da ocorrência ou junta o aviso a ele. Não faz commit (quem chama confirma).
    Um aviso repetido (mesma antecedência) não muda nada: o agendador pode passar pelo mesmo aviso mais de uma vez."""
    item = db.session.scalar(
        select(Notificacao).where(
            Notificacao.user_id == user_id,
            Notificacao.activity_id == activity.id,
            Notificacao.occurrence_date == occurrence,
        )
    )
    if item is None:
        item = Notificacao(
            user_id=user_id,
            activity_id=activity.id,
            occurrence_date=occurrence,
            day=day,
            start_time=start_time,
            title=activity.title,
            color=cor,
            serie=activity.freq is not None,
            avisos=lead,
            fire_at=fire_at,
            read_at=None,
            created_at=now,
        )
        db.session.add(item)
    else:
        avisos = set(filter(None, item.avisos.split(",")))
        if lead in avisos:
            return item
        avisos.add(lead)
        item.avisos = ",".join(sorted(avisos))
        if as_utc(item.fire_at) < as_utc(fire_at):
            item.fire_at = fire_at
        item.title = activity.title
        item.day = day
        item.start_time = start_time
        item.color = cor
        item.read_at = None  # um aviso novo deixa o item não lido de novo
    db.session.flush()
    _limitar(user_id)
    return item


def _limitar(user_id: int) -> None:
    total = db.session.scalar(select(func.count(Notificacao.id)).where(Notificacao.user_id == user_id))
    excesso = total - LIMITE_POR_USUARIO
    if excesso > 0:
        antigos = db.session.scalars(
            select(Notificacao.id).where(Notificacao.user_id == user_id)
            .order_by(Notificacao.fire_at, Notificacao.id).limit(excesso)
        ).all()
        db.session.execute(delete(Notificacao).where(Notificacao.id.in_(antigos)))


def limpar_antigas(now=None) -> None:
    now = now or utc_now()
    db.session.execute(delete(Notificacao).where(Notificacao.created_at < now - RETENCAO))


def serializar(item: Notificacao, now=None) -> dict:
    now = now or utc_now()
    fire = as_utc(item.fire_at)
    return {
        "id": item.id,
        "activity_id": item.activity_id,
        "occurrence_date": item.occurrence_date.isoformat(),
        "day": item.day.isoformat(),
        "start_time": item.start_time,
        "title": item.title,
        "color": item.color or PADRAO_COR,
        "serie": bool(item.serie),
        "fire_at": fire.isoformat(),
        "minutes_ago": max(0, int((now - fire).total_seconds() // 60)),
        "read": item.read_at is not None,
    }


def codificar_cursor(item: Notificacao) -> str:
    """Cursor composto (fire_at, id) em "microssegundos-id": só dígitos e hífen, sem precisar de codificação na URL."""
    return f"{int(as_utc(item.fire_at).timestamp() * 1_000_000)}-{item.id}"


def decodificar_cursor(texto: str) -> tuple[datetime, int]:
    try:
        micros, item_id = texto.split("-", 1)
        instante = datetime.fromtimestamp(int(micros) / 1_000_000, tz=timezone.utc)
        return instante, int(item_id)
    except (ValueError, TypeError, OverflowError, OSError):
        raise ValueError("cursor inválido") from None


def listar(user_id: int, limite: int, cursor: str | None) -> tuple[list[dict], str | None]:
    """Mais recentes primeiro, por (fire_at, id). Índice: (user_id, fire_at)."""
    consulta = select(Notificacao).where(Notificacao.user_id == user_id)
    if cursor is not None:
        fire, item_id = decodificar_cursor(cursor)
        consulta = consulta.where(
            or_(Notificacao.fire_at < fire, and_(Notificacao.fire_at == fire, Notificacao.id < item_id))
        )
    itens = list(db.session.scalars(
        consulta.order_by(Notificacao.fire_at.desc(), Notificacao.id.desc()).limit(limite + 1)
    ))
    proximo = None
    if len(itens) > limite:
        itens = itens[:limite]
        proximo = codificar_cursor(itens[-1])
    agora = utc_now()
    return [serializar(i, agora) for i in itens], proximo


def contar_nao_lidas(user_id: int) -> int:
    return db.session.scalar(
        select(func.count(Notificacao.id)).where(Notificacao.user_id == user_id, Notificacao.read_at.is_(None))
    )


def _do_usuario(user_id: int, item_id: int) -> Notificacao | None:
    return db.session.scalar(select(Notificacao).where(Notificacao.id == item_id, Notificacao.user_id == user_id))


def marcar_lida(user_id: int, item_id: int) -> bool:
    item = _do_usuario(user_id, item_id)
    if item is None:
        return False
    item.read_at = item.read_at or utc_now()
    db.session.commit()
    return True


def marcar_por_ocorrencia(user_id: int, activity_id: int, occurrence) -> None:
    """Tocar no aviso do celular: marca o item correspondente como lido (sem erro se não existir)."""
    item = db.session.scalar(
        select(Notificacao).where(
            Notificacao.user_id == user_id,
            Notificacao.activity_id == activity_id,
            Notificacao.occurrence_date == occurrence,
        )
    )
    if item is not None and item.read_at is None:
        item.read_at = utc_now()
        db.session.commit()


def marcar_todas(user_id: int) -> None:
    db.session.execute(
        Notificacao.__table__.update()
        .where(Notificacao.user_id == user_id, Notificacao.read_at.is_(None))
        .values(read_at=utc_now())
    )
    db.session.commit()


def apagar(user_id: int, item_id: int) -> bool:
    item = _do_usuario(user_id, item_id)
    if item is None:
        return False
    db.session.delete(item)
    db.session.commit()
    return True


def limpar(user_id: int) -> None:
    db.session.execute(delete(Notificacao).where(Notificacao.user_id == user_id))
    db.session.commit()
