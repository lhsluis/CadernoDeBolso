"""adesivos soltos: região "pagina-direita" (a página direita inteira aceita adesivos)

Só troca o CHECK de region em page_stickers (SQLite: recriação pelo batch, que copia todas as linhas,
índices, chaves estrangeiras e os outros CHECKs). Nenhuma outra tabela muda.
Downgrade: adesivos em "pagina-direita" passam para "postits" (não são apagados) e volta o CHECK antigo.

Revision ID: d4a7f2c9e1b3
Revises: c9e3b7a1d2f4
Create Date: 2026-12-29 18:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "d4a7f2c9e1b3"
down_revision = "c9e3b7a1d2f4"
branch_labels = None
depends_on = None

CHECK_NOME = "ck_page_stickers_region_valid"
REGIOES_ANTIGAS = (
    "cabecalho", "cabecalho-direita", "horas", "postits", "mes-grade",
    "ano-mes-0", "ano-mes-1", "ano-mes-2", "ano-mes-3", "ano-mes-4", "ano-mes-5",
    "ano-mes-6", "ano-mes-7", "ano-mes-8", "ano-mes-9", "ano-mes-10", "ano-mes-11",
    "semana-dia-0", "semana-dia-1", "semana-dia-2", "semana-dia-3", "semana-dia-4",
    "semana-dia-5", "semana-dia-6",
)
REGIOES_NOVAS = REGIOES_ANTIGAS[:2] + ("pagina-direita",) + REGIOES_ANTIGAS[2:]


def _lista(regioes):
    return ", ".join(f"'{r}'" for r in regioes)


def upgrade():
    with op.batch_alter_table("page_stickers", schema=None) as batch_op:
        batch_op.drop_constraint(op.f(CHECK_NOME), type_="check")
        batch_op.create_check_constraint(op.f(CHECK_NOME), f"region IN ({_lista(REGIOES_NOVAS)})")


def downgrade():
    # Antes do CHECK antigo: nada pode ficar com a região que ele não aceita.
    op.execute("UPDATE page_stickers SET region = 'postits' WHERE region = 'pagina-direita'")
    with op.batch_alter_table("page_stickers", schema=None) as batch_op:
        batch_op.drop_constraint(op.f(CHECK_NOME), type_="check")
        batch_op.create_check_constraint(op.f(CHECK_NOME), f"region IN ({_lista(REGIOES_ANTIGAS)})")
