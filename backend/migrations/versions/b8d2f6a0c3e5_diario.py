"""diário: notas com título e corpo ligadas a um dia

Cria diary_entries (user_id com CASCADE, date, title, body, created_at, updated_at).
Downgrade: remove a tabela e as notas de diário dela. Nenhuma outra tabela muda.

Revision ID: b8d2f6a0c3e5
Revises: a7c4e1f9b2d8
Create Date: 2026-12-29 20:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b8d2f6a0c3e5'
down_revision = 'a7c4e1f9b2d8'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('diary_entries',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('date', sa.Date(), nullable=False),
    sa.Column('title', sa.String(length=120), nullable=False),
    sa.Column('body', sa.Text(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint('length(body) >= 1 AND length(body) <= 20000', name=op.f('ck_diary_entries_body_length')),
    sa.CheckConstraint('length(title) >= 1 AND length(title) <= 120', name=op.f('ck_diary_entries_title_length')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_diary_entries_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_diary_entries'))
    )
    with op.batch_alter_table('diary_entries', schema=None) as batch_op:
        batch_op.create_index('ix_diary_entries_user_date', ['user_id', 'date'], unique=False)
        batch_op.create_index(batch_op.f('ix_diary_entries_user_id'), ['user_id'], unique=False)


def downgrade():
    with op.batch_alter_table('diary_entries', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_diary_entries_user_id'))
        batch_op.drop_index('ix_diary_entries_user_date')

    op.drop_table('diary_entries')
