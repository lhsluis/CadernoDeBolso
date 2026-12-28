"""adesivos soltos: tabela page_stickers (emoji colado em qualquer lugar da página do caderno)

Só aditiva: cria a tabela e o índice. Nenhuma tabela ou coluna existente muda.
Downgrade remove a tabela (e só ela).

Revision ID: c5b9e3d7a2f1
Revises: a4e8d2c1f7b9
Create Date: 2026-12-28 23:00:00.000000

"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "c5b9e3d7a2f1"
# Na junção com a outra migração em andamento (mesmo pai), trocar só esta linha pela revisão final.
down_revision = "a4e8d2c1f7b9"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "page_stickers",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("page_type", sa.String(length=6), nullable=False),
        sa.Column("anchor", sa.Date(), nullable=False),
        sa.Column("region", sa.String(length=20), nullable=False),
        sa.Column("x", sa.Float(), nullable=False),
        sa.Column("y", sa.Float(), nullable=False),
        sa.Column("size", sa.String(length=7), server_default="medio", nullable=False),
        sa.Column("rotation", sa.Float(), server_default="0", nullable=False),
        sa.Column("z_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("emoji", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("page_type IN ('dia', 'semana', 'mes', 'ano')", name=op.f("ck_page_stickers_page_type_valid")),
        sa.CheckConstraint("region IN ('cabecalho', 'cabecalho-direita', 'horas', 'postits', 'mes-grade', 'ano-mes-0', 'ano-mes-1', 'ano-mes-2', 'ano-mes-3', 'ano-mes-4', 'ano-mes-5', 'ano-mes-6', 'ano-mes-7', 'ano-mes-8', 'ano-mes-9', 'ano-mes-10', 'ano-mes-11', 'semana-dia-0', 'semana-dia-1', 'semana-dia-2', 'semana-dia-3', 'semana-dia-4', 'semana-dia-5', 'semana-dia-6')", name=op.f("ck_page_stickers_region_valid")),
        sa.CheckConstraint("size IN ('pequeno', 'medio', 'grande')", name=op.f("ck_page_stickers_size_valid")),
        sa.CheckConstraint("x >= 0 AND x <= 1 AND y >= 0 AND y <= 1", name=op.f("ck_page_stickers_fraction_range")),
        sa.CheckConstraint("rotation >= -180 AND rotation <= 180", name=op.f("ck_page_stickers_rotation_range")),
        sa.CheckConstraint("z_order >= 0", name=op.f("ck_page_stickers_z_order_nonnegative")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_page_stickers_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_page_stickers")),
    )
    op.create_index(op.f("ix_page_stickers_user_id"), "page_stickers", ["user_id"], unique=False)
    op.create_index("ix_page_stickers_user_page", "page_stickers", ["user_id", "page_type", "anchor"], unique=False)


def downgrade():
    op.drop_index("ix_page_stickers_user_page", table_name="page_stickers")
    op.drop_index(op.f("ix_page_stickers_user_id"), table_name="page_stickers")
    op.drop_table("page_stickers")
