"""Adesivos soltos do caderno. Cada um pertence a uma página (tipo + data-âncora, ver domain/adesivos_soltos.py).
Limite de 20 por página. Posse por user_id: adesivo de outro usuário responde NOT_FOUND."""

from datetime import date

from sqlalchemy import func, select

from domain.adesivos_soltos import ancora, MAXIMO_POR_PAGINA
from domain.clock import utc_now
from errors import PAGE_STICKER_LIMIT_REACHED, ApiError
from extensions import db
from models import PageSticker
from services.ownership import get_owned_by


def serialize(item: PageSticker) -> dict:
    return {
        "id": item.id,
        "tipo": item.page_type,
        "data": item.anchor.isoformat(),
        "regiao": item.region,
        "x": item.x,
        "y": item.y,
        "tamanho": item.size,
        "giro": item.rotation,
        "ordem": item.z_order,
        "emoji": item.emoji,
    }


def _da_pagina(user_id: int, tipo: str, anchor: date):
    return PageSticker.user_id == user_id, PageSticker.page_type == tipo, PageSticker.anchor == anchor


def list_page(user, tipo: str, dia: date) -> list[dict]:
    """Adesivos da página que contém `dia`, do de trás para o da frente."""
    anchor = ancora(tipo, dia, user.week_start)
    itens = db.session.scalars(
        select(PageSticker).where(*_da_pagina(user.id, tipo, anchor)).order_by(PageSticker.z_order, PageSticker.id)
    ).all()
    return [serialize(item) for item in itens]


def create_sticker(user, data) -> PageSticker:
    anchor = ancora(data.tipo, data.data, user.week_start)
    total = db.session.scalar(select(func.count(PageSticker.id)).where(*_da_pagina(user.id, data.tipo, anchor)))
    if total >= MAXIMO_POR_PAGINA:
        raise ApiError(PAGE_STICKER_LIMIT_REACHED)
    topo = db.session.scalar(select(func.max(PageSticker.z_order)).where(*_da_pagina(user.id, data.tipo, anchor)))
    now = utc_now()
    item = PageSticker(
        user_id=user.id,
        page_type=data.tipo,
        anchor=anchor,
        region=data.regiao,
        x=data.x,
        y=data.y,
        size=data.tamanho,
        rotation=data.giro,
        z_order=0 if topo is None else topo + 1,
        emoji=data.emoji,
        created_at=now,
        updated_at=now,
    )
    db.session.add(item)
    db.session.commit()
    return item


def update_sticker(user, sticker_id: int, changes: dict) -> PageSticker:
    item = get_owned_by(PageSticker, user.id, sticker_id)
    for campo, coluna in (("regiao", "region"), ("x", "x"), ("y", "y"), ("giro", "rotation"), ("ordem", "z_order"), ("emoji", "emoji")):
        if campo in changes:
            setattr(item, coluna, changes[campo])
    if "tamanho" in changes:
        item.size = changes["tamanho"]
    item.updated_at = utc_now()
    db.session.commit()
    return item


def delete_sticker(user, sticker_id: int) -> None:
    item = get_owned_by(PageSticker, user.id, sticker_id)
    db.session.delete(item)
    db.session.commit()
