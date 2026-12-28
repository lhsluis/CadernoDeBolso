"""redefinição de senha pelo administrador: troca obrigatória e validade da senha temporária

Só aditiva: ADD COLUMN simples, sem recriar a tabela users (uma migração antiga que recriava a
tabela apagava atividades em cascata). Os dois campos têm valor padrão, então usuários existentes
continuam sem troca obrigatória. Downgrade remove as colunas (SQLite: recriação pelo batch, com
foreign_keys desligado pelo env.py).

Revision ID: a4e8d2c1f7b9
Revises: f3a1c9e2b7d4
Create Date: 2026-12-28 23:00:00.000000

"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = 'a4e8d2c1f7b9'
down_revision = 'f3a1c9e2b7d4'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'users',
        sa.Column('must_change_password', sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column('users', sa.Column('temp_password_until', sa.DateTime(timezone=True), nullable=True))


def downgrade():
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('temp_password_until')
        batch_op.drop_column('must_change_password')
