"""post-its (substituem day_notes) e cidade do usuário

Revision ID: 5de6773de6d7
Revises: 384b530aa706
Create Date: 2026-12-28 18:00:00

Upgrade: cria `notes`, copia cada day_notes para post-its de dia (textos com mais de 1000
caracteres viram vários post-its, sem perder texto), só então remove day_notes e cria as
colunas de cidade em users.

Downgrade: recria day_notes com um registro por dia (os post-its do dia unidos; um texto dividido
pelo upgrade volta inteiro, e post-its separados ficam com linha em branco entre eles; máximo 4000). Post-its de semana não cabem em day_notes e são descartados.
"""
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa


revision = "5de6773de6d7"
down_revision = "384b530aa706"
branch_labels = None
depends_on = None

NOTE_MAX = 1000
DAY_NOTE_MAX = 4000
DEFAULT_COLOR = "#f2de9b"


def _stamp(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).replace(tzinfo=None).strftime("%Y-%m-%d %H:%M:%S.%f")


def _join_parts(parts: list[str]) -> str:
    """Une os post-its de um dia. Parte com exatamente NOTE_MAX caracteres foi cortada pelo upgrade:
    volta colada à seguinte; as demais são separadas por linha em branco."""
    out = ""
    for index, part in enumerate(parts):
        if index:
            out += "" if len(parts[index - 1]) == NOTE_MAX else "\n\n"
        out += part
    return out


def upgrade():
    op.create_table(
        "notes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("scope", sa.String(length=4), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("text", sa.String(length=1000), nullable=False),
        sa.Column("color", sa.String(length=7), server_default="#f2de9b", nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("scope IN ('day', 'week')", name=op.f("ck_notes_scope_valid")),
        sa.CheckConstraint(
            "color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'",
            name=op.f("ck_notes_color_hex"),
        ),
        sa.CheckConstraint("position >= 0", name=op.f("ck_notes_position_nonnegative")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_notes_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notes")),
    )
    op.create_index(op.f("ix_notes_user_id"), "notes", ["user_id"], unique=False)
    op.create_index("ix_notes_user_scope_date", "notes", ["user_id", "scope", "date"], unique=False)

    # Cópia: cada dia vira post-its de dia, sem perder texto.
    conn = op.get_bind()
    rows = conn.execute(sa.text("SELECT user_id, date, text FROM day_notes ORDER BY user_id, date")).fetchall()
    now = _stamp(datetime.now(timezone.utc))
    insert = sa.text(
        "INSERT INTO notes (user_id, scope, date, text, color, position, created_at, updated_at) "
        "VALUES (:user_id, 'day', :date, :text, :color, :position, :now, :now)"
    )
    for user_id, day, text in rows:
        for position, start in enumerate(range(0, len(text), NOTE_MAX)):
            conn.execute(
                insert,
                {
                    "user_id": user_id,
                    "date": day,
                    "text": text[start:start + NOTE_MAX],
                    "color": DEFAULT_COLOR,
                    "position": position,
                    "now": now,
                },
            )

    op.drop_index(op.f("ix_day_notes_user_id"), table_name="day_notes")
    op.drop_table("day_notes")

    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("city_name", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("city_region", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("city_country", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("city_lat", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("city_lon", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("city_timezone", sa.String(length=64), nullable=True))


def downgrade():
    # 1. Lê os post-its de dia antes de qualquer mudança de tabela: recriar `users` (batch no SQLite)
    #    dispara o ON DELETE CASCADE e apagaria `notes`.
    conn = op.get_bind()
    rows = conn.execute(
        sa.text(
            "SELECT user_id, date, text FROM notes WHERE scope = 'day' "
            "ORDER BY user_id, date, position, id"
        )
    ).fetchall()
    merged: dict[tuple, list[str]] = {}
    for user_id, day, text in rows:
        merged.setdefault((user_id, day), []).append(text)

    # 2. Remove as colunas de cidade (recria users).
    with op.batch_alter_table("users", schema=None) as batch_op:
        for column in ("city_timezone", "city_lon", "city_lat", "city_country", "city_region", "city_name"):
            batch_op.drop_column(column)

    # 3. Recria day_notes e grava um registro por dia.
    op.create_table(
        "day_notes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("text", sa.String(length=4000), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_day_notes_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_day_notes")),
        sa.UniqueConstraint("user_id", "date", name="uq_day_notes_user_date"),
    )
    op.create_index(op.f("ix_day_notes_user_id"), "day_notes", ["user_id"], unique=False)
    insert = sa.text("INSERT INTO day_notes (user_id, date, text) VALUES (:user_id, :date, :text)")
    for (user_id, day), parts in merged.items():
        conn.execute(insert, {"user_id": user_id, "date": day, "text": _join_parts(parts)[:DAY_NOTE_MAX]})

    # 4. Remove notes. Post-its de semana não cabem em day_notes e são descartados.
    op.drop_index("ix_notes_user_scope_date", table_name="notes")
    op.drop_index(op.f("ix_notes_user_id"), table_name="notes")
    op.drop_table("notes")
