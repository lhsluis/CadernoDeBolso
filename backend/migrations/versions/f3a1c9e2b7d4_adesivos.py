"""adesivos de emoji: atividade, exceção de ocorrência e post-it

Só aditiva. Downgrade remove as colunas (SQLite: recriação da tabela pelo batch).

Revision ID: f3a1c9e2b7d4
Revises: ce9f3f0d9bb5
Create Date: 2026-12-28 22:00:00.000000

"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = 'f3a1c9e2b7d4'
down_revision = 'ce9f3f0d9bb5'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('activities', schema=None) as batch_op:
        batch_op.add_column(sa.Column('sticker', sa.String(length=64), nullable=True))
    with op.batch_alter_table('activity_exceptions', schema=None) as batch_op:
        batch_op.add_column(sa.Column('sticker', sa.String(length=64), nullable=True))
    with op.batch_alter_table('notes', schema=None) as batch_op:
        batch_op.add_column(sa.Column('stickers', sa.Text(), nullable=False, server_default='[]'))


def downgrade():
    with op.batch_alter_table('notes', schema=None) as batch_op:
        batch_op.drop_column('stickers')
    with op.batch_alter_table('activity_exceptions', schema=None) as batch_op:
        batch_op.drop_column('sticker')
    with op.batch_alter_table('activities', schema=None) as batch_op:
        batch_op.drop_column('sticker')
