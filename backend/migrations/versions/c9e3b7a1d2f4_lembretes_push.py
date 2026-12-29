"""lembretes por push: aparelhos inscritos, avisos por atividade, entregas e trava do agendador

Só aditiva: duas colunas novas em users (ADD COLUMN, com padrão) e cinco tabelas novas (inclui o sino de notificações). Nenhuma tabela
existente é recriada. Downgrade remove as tabelas e as colunas (SQLite: recriação pelo batch, com
foreign_keys desligado pelo env.py).

Revision ID: c9e3b7a1d2f4
Revises: c5b9e3d7a2f1
Create Date: 2026-12-29 10:00:00.000000

"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = 'c9e3b7a1d2f4'
down_revision = 'c5b9e3d7a2f1'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('reminder_tz', sa.String(length=64), nullable=True))
        batch_op.add_column(
            sa.Column('reminder_hide_content', sa.Boolean(), nullable=False, server_default=sa.false())
        )

    op.create_table(
        'push_subscriptions',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('endpoint', sa.String(length=1024), nullable=False),
        sa.Column('p256dh', sa.String(length=255), nullable=False),
        sa.Column('auth', sa.String(length=64), nullable=False),
        sa.Column('device_name', sa.String(length=80), server_default='Aparelho', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], name='fk_push_subscriptions_user_id_users',
                                ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name='pk_push_subscriptions'),
        sa.UniqueConstraint('endpoint', name='uq_push_subscriptions_endpoint'),
    )
    op.create_index('ix_push_subscriptions_user_id', 'push_subscriptions', ['user_id'], unique=False)

    op.create_table(
        'activity_reminders',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('activity_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('lead', sa.String(length=8), nullable=False),
        sa.Column('next_fire_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('next_occurrence', sa.Date(), nullable=True),
        sa.Column('attempts', sa.Integer(), server_default='0', nullable=False),
        sa.Column('retry_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('sino_em', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("lead IN ('at','10m','30m','1h','1d','day8','eve20')",
                           name='ck_activity_reminders_lead_valid'),
        sa.ForeignKeyConstraint(['activity_id'], ['activities.id'],
                                name='fk_activity_reminders_activity_id_activities', ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'],
                                name='fk_activity_reminders_user_id_users', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name='pk_activity_reminders'),
        sa.UniqueConstraint('activity_id', 'lead', name='uq_activity_reminders_activity_lead'),
    )
    op.create_index('ix_activity_reminders_activity_id', 'activity_reminders', ['activity_id'], unique=False)
    op.create_index('ix_activity_reminders_user_id', 'activity_reminders', ['user_id'], unique=False)
    op.create_index('ix_activity_reminders_next_fire', 'activity_reminders', ['next_fire_at'], unique=False)

    op.create_table(
        'reminder_deliveries',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('subscription_id', sa.Integer(), nullable=False),
        sa.Column('activity_id', sa.Integer(), nullable=False),
        sa.Column('occurrence_date', sa.Date(), nullable=False),
        sa.Column('lead', sa.String(length=8), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['subscription_id'], ['push_subscriptions.id'],
                                name='fk_reminder_deliveries_subscription_id_push_subscriptions',
                                ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['activity_id'], ['activities.id'],
                                name='fk_reminder_deliveries_activity_id_activities', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name='pk_reminder_deliveries'),
        sa.UniqueConstraint('subscription_id', 'activity_id', 'occurrence_date', 'lead',
                            name='uq_reminder_deliveries_once'),
    )
    op.create_index('ix_reminder_deliveries_subscription_id', 'reminder_deliveries', ['subscription_id'],
                    unique=False)
    op.create_index('ix_reminder_deliveries_created', 'reminder_deliveries', ['created_at'], unique=False)

    op.create_table(
        'notificacoes',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('activity_id', sa.Integer(), nullable=False),
        sa.Column('occurrence_date', sa.Date(), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('start_time', sa.String(length=5), nullable=True),
        sa.Column('title', sa.String(length=120), nullable=False),
        sa.Column('color', sa.String(length=7), server_default='#a9c5a0', nullable=False),
        sa.Column('serie', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column('avisos', sa.String(length=32), server_default='', nullable=False),
        sa.Column('fire_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('read_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], name='fk_notificacoes_user_id_users', ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['activity_id'], ['activities.id'],
                                name='fk_notificacoes_activity_id_activities', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name='pk_notificacoes'),
        sa.UniqueConstraint('user_id', 'activity_id', 'occurrence_date', name='uq_notificacoes_ocorrencia'),
    )
    op.create_index('ix_notificacoes_user_id', 'notificacoes', ['user_id'], unique=False)
    op.create_index('ix_notificacoes_activity_id', 'notificacoes', ['activity_id'], unique=False)
    op.create_index('ix_notificacoes_user_fire', 'notificacoes', ['user_id', 'fire_at'], unique=False)

    op.create_table(
        'scheduler_leases',
        sa.Column('name', sa.String(length=40), nullable=False),
        sa.Column('owner', sa.String(length=64), nullable=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('name', name='pk_scheduler_leases'),
    )


def downgrade():
    op.drop_table('scheduler_leases')
    op.drop_index('ix_notificacoes_user_fire', table_name='notificacoes')
    op.drop_index('ix_notificacoes_activity_id', table_name='notificacoes')
    op.drop_index('ix_notificacoes_user_id', table_name='notificacoes')
    op.drop_table('notificacoes')
    op.drop_index('ix_reminder_deliveries_created', table_name='reminder_deliveries')
    op.drop_index('ix_reminder_deliveries_subscription_id', table_name='reminder_deliveries')
    op.drop_table('reminder_deliveries')
    op.drop_index('ix_activity_reminders_next_fire', table_name='activity_reminders')
    op.drop_index('ix_activity_reminders_user_id', table_name='activity_reminders')
    op.drop_index('ix_activity_reminders_activity_id', table_name='activity_reminders')
    op.drop_table('activity_reminders')
    op.drop_index('ix_push_subscriptions_user_id', table_name='push_subscriptions')
    op.drop_table('push_subscriptions')
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('reminder_hide_content')
        batch_op.drop_column('reminder_tz')
