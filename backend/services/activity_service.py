"""Atividades do caderno: séries, ocorrências, exceções, conclusão e busca.

Modelo:
- Item de um dia (ou intervalo date..end_date) não repete: uma linha em `activities`.
- Série repetida: uma linha com `freq`. Ocorrências saem de domain/recurrence.py na leitura.
- Mudança em uma ocorrência (cancelar, mover, editar, concluir) vira uma linha em
  `activity_exceptions`, chave (série, data original).
"""

from datetime import date, datetime, timedelta

from sqlalchemy import and_, func, or_, select

from domain.clock import utc_now
from domain.recurrence import Rule, is_occurrence, occurrences_between
from domain.text_search import escape_like, fold
from errors import ACTIVITY_LIMIT_REACHED, NOT_FOUND, VALIDATION_ERROR, ApiError
from extensions import db
from models import Activity, ActivityException, Category
from services.ownership import get_owned_by

DEFAULT_COLOR = "#a9c5a0"
MAX_ACTIVITIES_PER_USER = 20000
MAX_SPAN_DAYS = 366
SEARCH_LIMIT = 50


# --- Helpers de representação --------------------------------------------------


def _rule_of(activity: Activity) -> Rule | None:
    if activity.freq is None:
        return None
    return Rule(
        freq=activity.freq,
        interval=activity.interval,
        weekdays=tuple(parse_weekdays(activity.weekdays)),
        until=activity.until,
    )


def parse_weekdays(stored: str) -> list[int]:
    return [int(part) for part in stored.split(",") if part != ""]


def _store_weekdays(days: list[int]) -> str:
    return ",".join(str(day) for day in sorted(set(days)))


def _recurrence_json(activity: Activity) -> dict | None:
    if activity.freq is None:
        return None
    return {
        "freq": activity.freq,
        "interval": activity.interval,
        "weekdays": parse_weekdays(activity.weekdays),
        "until": activity.until.isoformat() if activity.until else None,
    }


def _category_colors(user_id: int) -> dict[int, str]:
    rows = db.session.execute(select(Category.id, Category.color).where(Category.user_id == user_id))
    return {cid: color for cid, color in rows}


def _sort_key(item: dict):
    start = item["start_time"]
    return (item["date"], start is not None, start or "", item["position"], item["id"])


def _item(activity: Activity, categories: dict[int, str], occurrence: date | None,
          eff_date: date, exc: ActivityException | None) -> dict:
    """Item de leitura de uma ocorrência (ou do item único / da série)."""
    own_color = (exc.color if exc and exc.color else None) or activity.color
    sticker = (exc.sticker if exc and exc.sticker else None) or activity.sticker
    start_time = exc.start_time if exc and exc.start_time is not None else activity.start_time
    end_time = exc.end_time if exc and exc.end_time is not None else activity.end_time
    end_date = None
    if activity.freq is None:
        end_date = activity.end_date
    # Par de horários inválido (ex.: a série mudou o início e a ocorrência ficou com fim antes): sem fim.
    if end_time is not None and (start_time is None or (end_date is None and end_time <= start_time)):
        end_time = None
    inherited = categories.get(activity.category_id) if activity.category_id else None
    effective = own_color or inherited or DEFAULT_COLOR
    done = activity.done_at is not None if activity.freq is None else bool(exc and exc.done_at is not None)
    return {
        "id": activity.id,
        "occurrence_date": occurrence.isoformat() if occurrence else None,
        "title": (exc.title if exc and exc.title is not None else activity.title),
        "note": (exc.note if exc and exc.note is not None else activity.note),
        "date": eff_date.isoformat(),
        "end_date": end_date.isoformat() if end_date else None,
        "start_time": start_time,
        "end_time": end_time,
        "category_id": activity.category_id,
        "color": effective,
        "own_color": own_color,
        "sticker": sticker,
        "done": done,
        "position": activity.position,
        "recurrence": _recurrence_json(activity),
    }


def serialize_series(activity: Activity, user_id: int) -> dict:
    """Item da série inteira (GET/POST/PATCH /activities/<id>)."""
    return _item(activity, _category_colors(user_id), None, activity.date, None)


# --- Validação de regras (série e ocorrência) -----------------------------------


def _validate_span(start_date: date, end_date: date | None, start_time: str | None,
                   end_time: str | None, rule: Rule | None) -> None:
    fields: dict[str, str] = {}
    if end_date is not None:
        if rule is not None:
            fields["end_date"] = "Atividade repetida não pode ter data final."
        elif end_date < start_date:
            fields["end_date"] = "Data final antes da inicial."
        elif (end_date - start_date).days > MAX_SPAN_DAYS:
            fields["end_date"] = f"Período máximo de {MAX_SPAN_DAYS} dias."
    if end_time is not None and start_time is None:
        fields["end_time"] = "Informe o horário de início antes do fim."
    if end_date is None and start_time and end_time and end_time <= start_time:
        fields["end_time"] = "O fim deve ser depois do início."
    if rule is not None:
        if rule.until is not None and rule.until < start_date:
            fields["until"] = "Data final da repetição antes do início."
        if rule.weekdays and rule.freq != "weekly":
            fields["recurrence"] = "Dias da semana só valem para repetição semanal."
    if fields:
        raise ApiError(VALIDATION_ERROR, fields=fields)


def _rule_from_input(rec) -> Rule | None:
    if rec is None:
        return None
    return Rule(
        freq=rec.freq,
        interval=rec.interval,
        weekdays=tuple(sorted(set(rec.weekdays))),
        until=rec.until,
    )


def _check_category(user_id: int, category_id: int | None) -> None:
    if category_id is None:
        return
    exists = db.session.scalar(
        select(Category.id).where(Category.id == category_id, Category.user_id == user_id)
    )
    if exists is None:
        raise ApiError(VALIDATION_ERROR, fields={"category_id": "Categoria inválida."})


def _next_position(user_id: int) -> int:
    top = db.session.scalar(select(func.max(Activity.position)).where(Activity.user_id == user_id))
    return 0 if top is None else top + 1


def _apply_rule(activity: Activity, rule: Rule | None) -> None:
    if rule is None:
        activity.freq = None
        activity.interval = 1
        activity.weekdays = ""
        activity.until = None
    else:
        activity.freq = rule.freq
        activity.interval = rule.interval
        activity.weekdays = _store_weekdays(list(rule.weekdays))
        activity.until = rule.until


# --- Séries ----------------------------------------------------------------------


def create_activity(user_id: int, data) -> Activity:
    count = db.session.scalar(select(func.count(Activity.id)).where(Activity.user_id == user_id))
    if count >= MAX_ACTIVITIES_PER_USER:
        raise ApiError(ACTIVITY_LIMIT_REACHED)
    _check_category(user_id, data.category_id)
    rule = _rule_from_input(data.recurrence)
    _validate_span(data.date, data.end_date, data.start_time, data.end_time, rule)

    now = utc_now()
    activity = Activity(
        user_id=user_id,
        title=data.title,
        note=data.note,
        search_key=fold(f"{data.title} {data.note}"),
        date=data.date,
        end_date=data.end_date,
        start_time=data.start_time,
        end_time=data.end_time,
        category_id=data.category_id,
        color=data.color,
        sticker=data.sticker,
        position=data.position if data.position is not None else _next_position(user_id),
        created_at=now,
        updated_at=now,
    )
    _apply_rule(activity, rule)
    db.session.add(activity)
    db.session.commit()
    return activity


def update_activity(user_id: int, activity: Activity, changes: dict) -> Activity:
    """Muda a série. Exceções que deixam de ser ocorrência (por data ou regra nova) são apagadas."""
    if "category_id" in changes:
        _check_category(user_id, changes["category_id"])

    new_date = changes.get("date", activity.date)
    new_end = changes.get("end_date", activity.end_date)
    new_start = changes.get("start_time", activity.start_time)
    new_end_time = changes.get("end_time", activity.end_time)
    if "recurrence" in changes:
        rule = _rule_from_input(changes["recurrence"])
    else:
        rule = _rule_of(activity)
    _validate_span(new_date, new_end, new_start, new_end_time, rule)

    rule_or_date_changed = ("date" in changes) or ("recurrence" in changes)
    for field in ("title", "note", "end_date", "start_time", "end_time", "category_id", "color", "sticker",
                  "position", "date"):
        if field in changes:
            setattr(activity, field, changes[field])
    if "title" in changes or "note" in changes:
        activity.search_key = fold(f"{activity.title} {activity.note}")
    if "recurrence" in changes:
        _apply_rule(activity, rule)

    if rule_or_date_changed:
        for exc in list(db.session.scalars(select(ActivityException).where(ActivityException.activity_id == activity.id))):
            if not is_occurrence(activity.date, rule, exc.occurrence_date):
                db.session.delete(exc)

    activity.updated_at = utc_now()
    db.session.commit()
    return activity


def get_series(user_id: int, activity_id: int) -> Activity:
    return get_owned_by(Activity, user_id, activity_id)


def delete_series(user_id: int, activity: Activity) -> None:
    db.session.delete(activity)
    db.session.commit()


# --- Leitura: ocorrências no intervalo ---------------------------------------------


def list_occurrences(user_id: int, start: date, end: date) -> list[dict]:
    """Ocorrências que tocam [start, end]. Número de consultas fixo (3), sem N+1."""
    categories = _category_colors(user_id)
    # Séries que têm exceção movida para dentro do período entram mesmo fora das datas da série
    # (movida para antes do início ou depois do until). Subconsulta: sem lista de ids nem N+1.
    series_with_moved_in = select(ActivityException.activity_id).where(
        ActivityException.date.between(start, end)
    )
    activities = list(
        db.session.scalars(
            select(Activity).where(
                Activity.user_id == user_id,
                or_(
                    # item de um dia ou intervalo: toca o período se termina depois do início
                    (Activity.freq.is_(None) & (Activity.date <= end)
                     & (func.coalesce(Activity.end_date, Activity.date) >= start)),
                    # série com ocorrência no período
                    and_(Activity.freq.isnot(None), Activity.date <= end,
                         or_(Activity.until.is_(None), Activity.until >= start)),
                    # série com exceção movida para dentro do período
                    and_(Activity.freq.isnot(None), Activity.id.in_(series_with_moved_in)),
                ),
            )
        )
    )
    # Exceções das séries do usuário que tocam o período: join com Activity (sem lista de ids).
    exceptions = list(
        db.session.scalars(
            select(ActivityException)
            .join(Activity, Activity.id == ActivityException.activity_id)
            .where(
                Activity.user_id == user_id,
                Activity.freq.isnot(None),
                or_(
                    ActivityException.occurrence_date.between(start, end),
                    ActivityException.date.between(start, end),
                ),
            )
        )
    )
    exc_by_activity: dict[int, dict[date, ActivityException]] = {}
    for exc in exceptions:
        exc_by_activity.setdefault(exc.activity_id, {})[exc.occurrence_date] = exc

    items: list[dict] = []
    for activity in activities:
        if activity.freq is None:
            # a consulta já filtrou: item de um dia ou intervalo que toca [start, end]
            items.append(_item(activity, categories, None, activity.date, None))
            continue
        rule = _rule_of(activity)
        excs = exc_by_activity.get(activity.id, {})
        generated = occurrences_between(activity.date, rule, start, end)
        generated_set = set(generated)
        for occ in generated:
            exc = excs.get(occ)
            if exc is not None and exc.cancelled:
                continue
            eff = exc.date if exc is not None and exc.date is not None else occ
            if start <= eff <= end:
                items.append(_item(activity, categories, occ, eff, exc))
        # exceções movidas para dentro do intervalo cuja data original está fora
        for occ, exc in excs.items():
            if occ in generated_set or exc.cancelled or exc.date is None:
                continue
            if start <= occ <= end:
                continue  # já tratada acima (ou cancelada/fora)
            if not is_occurrence(activity.date, rule, occ):
                continue
            if start <= exc.date <= end:
                items.append(_item(activity, categories, occ, exc.date, exc))

    items.sort(key=_sort_key)
    return items


# --- Ocorrência individual -----------------------------------------------------------


def _occurrence_or_404(activity: Activity, occ: date) -> None:
    rule = _rule_of(activity)
    if rule is None or not is_occurrence(activity.date, rule, occ):
        raise ApiError(NOT_FOUND)


def _get_or_create_exception(activity: Activity, occ: date) -> ActivityException:
    exc = db.session.scalar(
        select(ActivityException).where(
            ActivityException.activity_id == activity.id,
            ActivityException.occurrence_date == occ,
        )
    )
    if exc is None:
        exc = ActivityException(activity_id=activity.id, occurrence_date=occ)
        db.session.add(exc)
    return exc


def update_occurrence(user_id: int, activity: Activity, occ: date, changes: dict) -> dict:
    _occurrence_or_404(activity, occ)
    exc = db.session.scalar(
        select(ActivityException).where(
            ActivityException.activity_id == activity.id,
            ActivityException.occurrence_date == occ,
        )
    )
    cur = exc or ActivityException(activity_id=activity.id, occurrence_date=occ)

    new_date = changes["date"] if "date" in changes else cur.date
    new_start = changes["start_time"] if "start_time" in changes else cur.start_time
    new_end_time = changes["end_time"] if "end_time" in changes else cur.end_time
    # Campo ausente ou nulo herda a série: o valor efetivo é o que vale para validar.
    eff_start = new_start or activity.start_time
    eff_end_time = new_end_time or activity.end_time
    _validate_span(new_date or occ, None, eff_start, eff_end_time, None)

    if exc is None:
        db.session.add(cur)
    for field in ("title", "note", "date", "start_time", "end_time", "color", "sticker"):
        if field in changes:
            setattr(cur, field, changes[field])
    db.session.commit()
    eff = cur.date or occ
    categories = _category_colors(user_id)
    return _item(activity, categories, occ, eff, cur)


def cancel_occurrence(activity: Activity, occ: date) -> None:
    _occurrence_or_404(activity, occ)
    exc = _get_or_create_exception(activity, occ)
    exc.cancelled = True
    db.session.commit()


def set_done(activity: Activity, done: bool, occ: date | None) -> None:
    """Idempotente. Em série, só a ocorrência indicada muda."""
    now = utc_now()
    rule = _rule_of(activity)
    if rule is None:
        if occ is not None and occ != activity.date:
            raise ApiError(NOT_FOUND)
        if done:
            activity.done_at = activity.done_at or now
        else:
            activity.done_at = None
        db.session.commit()
        return

    if occ is None:
        raise ApiError(VALIDATION_ERROR, fields={"occurrence_date": "Obrigatório para atividade repetida."})
    _occurrence_or_404(activity, occ)
    exc = _get_or_create_exception(activity, occ)
    if done:
        exc.done_at = exc.done_at or now
    else:
        exc.done_at = None
        if not exc.cancelled and exc.date is None and exc.start_time is None and exc.end_time is None \
                and exc.title is None and exc.note is None and exc.color is None and exc.sticker is None:
            db.session.delete(exc)
    db.session.commit()


# --- Busca -------------------------------------------------------------------------


def search(user_id: int, term: str) -> list[dict]:
    pattern = f"%{escape_like(fold(term))}%"
    activities = db.session.scalars(
        select(Activity)
        .where(Activity.user_id == user_id, Activity.search_key.like(pattern, escape="\\"))
        .order_by(Activity.date, Activity.id)
        .limit(SEARCH_LIMIT)
    )
    categories = _category_colors(user_id)
    return [_item(a, categories, None, a.date, None) for a in activities]
