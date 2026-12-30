"""Modelos SQLAlchemy 2.x: usuários e convites de cadastro."""

from datetime import date, datetime

Day = date  # alias: colunas chamadas `date` sombreiam o tipo dentro das classes

from flask_login import UserMixin
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    false,
)
from sqlalchemy import LargeBinary
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from domain.clock import utc_now

# Nomes estáveis de constraints e índices: migrações iguais em SQLite e Postgres.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """Base declarativa com convenção de nomes para constraints."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class User(UserMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("week_start IN (0, 1)", name="week_start_valid"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # Normalizado em minúsculas (ver schemas.py). Único no banco.
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    first_name: Mapped[str] = mapped_column(String(60))
    last_name: Mapped[str] = mapped_column(String(60), default="", server_default="")
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Incrementado a cada troca de senha: invalida as outras sessões.
    session_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    # Senha temporária definida pelo administrador (flask user reset-password): a API só deixa ver a sessão,
    # trocar a senha e sair até a troca. Expira em temp_password_until (24 h); depois disso o login é recusado.
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    temp_password_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    # Início da semana no calendário: 0 = domingo, 1 = segunda.
    week_start: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # 2FA (TOTP) opcional. totp_secret é cifrado (Fernet, services/totp_crypto.py). Trocar a SECRET_KEY invalida o 2FA.
    totp_secret: Mapped[str | None] = mapped_column(String(255), default=None)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    totp_enabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    # Último passo de 30 s aceito: o mesmo código não vale duas vezes (consumo atômico no serviço).
    totp_last_used_step: Mapped[int | None] = mapped_column(Integer, default=None)
    # Tentativas erradas de 2FA por usuário (além do limite por IP). Ao atingir o máximo, bloqueia por um tempo.
    totp_fail_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    totp_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    # Cidade para a previsão (gravada no servidor a partir do id da busca; nunca vinda do cliente).
    city_name: Mapped[str | None] = mapped_column(String(120), default=None)
    city_region: Mapped[str | None] = mapped_column(String(120), default=None)
    city_country: Mapped[str | None] = mapped_column(String(120), default=None)
    city_lat: Mapped[float | None] = mapped_column(Float, default=None)
    city_lon: Mapped[float | None] = mapped_column(Float, default=None)
    city_timezone: Mapped[str | None] = mapped_column(String(64), default=None)
    # Fuso IANA do navegador (validado) usado para calcular os lembretes por push. Nulo = sem aparelho inscrito.
    reminder_tz: Mapped[str | None] = mapped_column(String(64), default=None)
    # Lembretes sem o conteúdo na tela bloqueada ("Você tem um lembrete").
    reminder_hide_content: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    passkeys: Mapped[list["Passkey"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True, order_by="Passkey.id"
    )

    def to_public_dict(self) -> dict:
        """Dados seguros para a API. Nunca inclui password_hash, segredo TOTP nem chaves de passkey."""
        return {
            "id": self.id,
            "email": self.email,
            "first_name": self.first_name,
            "last_name": self.last_name or None,
            "is_admin": self.is_admin,
            "week_start": self.week_start,
            "two_factor_enabled": bool(self.totp_enabled),
            "passkey_count": len(self.passkeys),
            "must_change_password": bool(self.must_change_password),
            "city": (
                {"name": self.city_name, "region": self.city_region, "country": self.city_country}
                if self.city_name
                else None
            ),
        }


class InviteCode(Base):
    __tablename__ = "invite_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    used_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), default=None
    )
    # Preenchido quando o admin revoga um convite pendente (status "revoked").
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    # None = gerado pela CLI (bootstrap).
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, default=None
    )


# --- Caderno: categorias, atividades, exceções de ocorrência, notas do dia e cores ---

HEX_COLOR_CHECK = "color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'"
REPEAT_FREQS = ("daily", "weekly", "monthly", "yearly")


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("user_id", "name_key", name="uq_categories_user_name"),
        CheckConstraint(HEX_COLOR_CHECK, name="color_hex"),
        CheckConstraint("position >= 0", name="position_nonnegative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(40))
    # Nome sem caixa e sem acento: a unicidade por usuário não diferencia maiúsculas.
    name_key: Mapped[str] = mapped_column(String(40))
    color: Mapped[str] = mapped_column(String(7))
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class Activity(Base):
    """Atividade do caderno. Se `freq` é nulo, é um item de um ou mais dias (date..end_date).

    Se `freq` existe, é uma série: as ocorrências são calculadas na leitura (domain/recurrence.py).
    Concluir uma ocorrência de série fica em ActivityException, não aqui.
    """

    __tablename__ = "activities"
    __table_args__ = (
        Index("ix_activities_user_date", "user_id", "date"),
        CheckConstraint("end_date IS NULL OR end_date >= date", name="end_after_start"),
        CheckConstraint("freq IS NULL OR end_date IS NULL", name="repeat_without_end_date"),
        CheckConstraint("end_time IS NULL OR start_time IS NOT NULL", name="end_time_needs_start"),
        CheckConstraint(
            "end_date IS NOT NULL OR start_time IS NULL OR end_time IS NULL OR end_time > start_time",
            name="single_day_end_after_start",
        ),
        CheckConstraint("freq IS NULL OR freq IN ('daily','weekly','monthly','yearly')", name="freq_valid"),
        CheckConstraint("interval >= 1 AND interval <= 52", name="interval_range"),
        CheckConstraint("until IS NULL OR until >= date", name="until_after_start"),
        CheckConstraint("position >= 0", name="position_nonnegative"),
        CheckConstraint(f"color IS NULL OR ({HEX_COLOR_CHECK})", name="color_hex"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(120))
    note: Mapped[str] = mapped_column(String(2000), default="", server_default="")
    # Título + nota, sem acento e em minúsculas: base da busca.
    search_key: Mapped[str] = mapped_column(Text, default="", server_default="")
    date: Mapped[Day] = mapped_column(Date)
    end_date: Mapped[Day | None] = mapped_column(Date, default=None)
    start_time: Mapped[str | None] = mapped_column(String(5), default=None)
    end_time: Mapped[str | None] = mapped_column(String(5), default=None)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True, default=None
    )
    # Cor própria. Nulo = herda da categoria (ou o padrão).
    color: Mapped[str | None] = mapped_column(String(7), default=None)
    # Adesivo: um emoji (ver domain/emoji.py). Nulo = sem adesivo.
    sticker: Mapped[str | None] = mapped_column(String(64), default=None)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    freq: Mapped[str | None] = mapped_column(String(10), default=None)
    interval: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    # Dias da semana separados por vírgula ("1,3,5"). Vazio = dia da semana de `date`.
    weekdays: Mapped[str] = mapped_column(String(20), default="", server_default="")
    until: Mapped[Day | None] = mapped_column(Date, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class ActivityException(Base):
    """Mudança em UMA ocorrência de uma série: cancelada, concluída, movida ou com campos próprios."""

    __tablename__ = "activity_exceptions"
    __table_args__ = (
        UniqueConstraint("activity_id", "occurrence_date", name="uq_activity_exceptions_occurrence"),
        CheckConstraint("end_time IS NULL OR start_time IS NOT NULL OR end_time IS NOT NULL", name="exc_time_shape"),
        CheckConstraint(f"color IS NULL OR ({HEX_COLOR_CHECK})", name="color_hex"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    activity_id: Mapped[int] = mapped_column(ForeignKey("activities.id", ondelete="CASCADE"), index=True)
    occurrence_date: Mapped[Day] = mapped_column(Date)
    cancelled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    date: Mapped[Day | None] = mapped_column(Date, default=None)
    start_time: Mapped[str | None] = mapped_column(String(5), default=None)
    end_time: Mapped[str | None] = mapped_column(String(5), default=None)
    title: Mapped[str | None] = mapped_column(String(120), default=None)
    note: Mapped[str | None] = mapped_column(String(2000), default=None)
    color: Mapped[str | None] = mapped_column(String(7), default=None)
    # Adesivo próprio da ocorrência. Nulo = herda o da série.
    sticker: Mapped[str | None] = mapped_column(String(64), default=None)


class UsedToken(Base):
    """Desafio ou estado já consumido (passkey, login em duas etapas). Guarda só o hash; o cookie não basta.

    digest é único: inserir um repetido falha, e isso vale entre processos. Expirados são apagados ao consumir.
    """

    __tablename__ = "used_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class PasswordResetToken(Base):
    """Link de redefinição de senha (uso único, 24 h). Guarda só o SHA-256 do token, nunca o token."""

    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # Quem gerou (o admin). Some se o admin for apagado; o promote --revoke apaga os pendentes dele.
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, default=None
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)


class RecoveryCode(Base):
    """Código de recuperação do 2FA. Guarda só o hash (werkzeug, com sal); uso único (used_at)."""

    __tablename__ = "recovery_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(String(255))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)


class Passkey(Base):
    """Passkey (WebAuthn): credencial pública. Login sem senha por digital/Face ID.

    credential_id é o id base64url que o navegador envia (único). public_key é a chave pública COSE.
    Apagada junto com o usuário (ondelete CASCADE).
    """

    __tablename__ = "passkeys"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    # base64url; o limite do WebAuthn é 1023 bytes (= 1364 caracteres em base64url).
    credential_id: Mapped[str] = mapped_column(String(1500), unique=True, nullable=False)
    public_key: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    sign_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    transports: Mapped[str | None] = mapped_column(String(100), nullable=True)  # CSV, ex.: "internal,hybrid"
    name: Mapped[str] = mapped_column(String(80), default="Meu aparelho", server_default="Meu aparelho", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)

    user: Mapped["User"] = relationship(back_populates="passkeys")


class Note(Base):
    """Post-it do caderno. scope "day": date é o dia. scope "week": date é a segunda-feira da semana do usuário."""

    __tablename__ = "notes"
    __table_args__ = (
        CheckConstraint("scope IN ('day', 'week')", name="scope_valid"),
        CheckConstraint(f"color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'", name="color_hex"),
        CheckConstraint("position >= 0", name="position_nonnegative"),
        Index("ix_notes_user_scope_date", "user_id", "scope", "date"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scope: Mapped[str] = mapped_column(String(4))
    date: Mapped[Day] = mapped_column(Date)
    text: Mapped[str] = mapped_column(String(1000))
    color: Mapped[str] = mapped_column(String(7), default="#f2de9b", server_default="#f2de9b")
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Adesivos do post-it (JSON: lista de {"emoji", "x", "y"}, até 3). Lista pequena, lida sempre com a nota:
    # coluna JSON na própria linha evita tabela extra e junções. Validada no schema (schemas.py).
    stickers: Mapped[str] = mapped_column(Text, default="[]", server_default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class DiaryEntry(Base):
    """Nota de diário: título e corpo ligados a um dia. Texto do corpo nunca vai para log."""

    __tablename__ = "diary_entries"
    __table_args__ = (
        CheckConstraint("length(title) >= 1 AND length(title) <= 120", name="title_length"),
        CheckConstraint("length(body) >= 1 AND length(body) <= 20000", name="body_length"),
        Index("ix_diary_entries_user_date", "user_id", "date"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    date: Mapped[Day] = mapped_column(Date)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class PageSticker(Base):
    """Adesivo solto na página do caderno (emoji colado em qualquer lugar). Pertence a uma página:
    tipo (dia, semana, mes, ano) e data-âncora normalizada (domain/adesivos_soltos.py).
    x e y são frações (0 a 1) da região (lista em domain/adesivos_soltos.py: blocos do calendário, da página
    direita e a própria página direita, "pagina-direita")."""

    __tablename__ = "page_stickers"
    __table_args__ = (
        CheckConstraint("page_type IN ('dia', 'semana', 'mes', 'ano')", name="page_type_valid"),
        CheckConstraint("region IN ('cabecalho', 'cabecalho-direita', 'pagina-direita', 'horas', 'postits', 'mes-grade', 'ano-mes-0', 'ano-mes-1', 'ano-mes-2', 'ano-mes-3', 'ano-mes-4', 'ano-mes-5', 'ano-mes-6', 'ano-mes-7', 'ano-mes-8', 'ano-mes-9', 'ano-mes-10', 'ano-mes-11', 'semana-dia-0', 'semana-dia-1', 'semana-dia-2', 'semana-dia-3', 'semana-dia-4', 'semana-dia-5', 'semana-dia-6')", name="region_valid"),
        CheckConstraint("size IN ('pequeno', 'medio', 'grande')", name="size_valid"),
        CheckConstraint("x >= 0 AND x <= 1 AND y >= 0 AND y <= 1", name="fraction_range"),
        CheckConstraint("rotation >= -180 AND rotation <= 180", name="rotation_range"),
        CheckConstraint("z_order >= 0", name="z_order_nonnegative"),
        Index("ix_page_stickers_user_page", "user_id", "page_type", "anchor"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    page_type: Mapped[str] = mapped_column(String(6))
    anchor: Mapped[Day] = mapped_column(Date)
    region: Mapped[str] = mapped_column(String(20))
    x: Mapped[float] = mapped_column(Float)
    y: Mapped[float] = mapped_column(Float)
    size: Mapped[str] = mapped_column(String(7), default="medio", server_default="medio")
    rotation: Mapped[float] = mapped_column(Float, default=0.0, server_default="0")
    z_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    emoji: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class UserColor(Base):
    """Cores personalizadas salvas pelo usuário (paleta do color picker), no máximo 24."""

    __tablename__ = "user_colors"
    __table_args__ = (
        UniqueConstraint("user_id", "color", name="uq_user_colors_user_color"),
        CheckConstraint(HEX_COLOR_CHECK, name="color_hex"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    color: Mapped[str] = mapped_column(String(7))


# --- Lembretes por push (Web Push): aparelhos, avisos por atividade, entregas e lease do agendador ---


class PushSubscription(Base):
    """Aparelho inscrito (PushSubscription do navegador). endpoint é a URL do serviço de push, única no banco."""

    __tablename__ = "push_subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(String(1024), unique=True)
    p256dh: Mapped[str] = mapped_column(String(255))
    auth: Mapped[str] = mapped_column(String(64))
    device_name: Mapped[str] = mapped_column(String(80), default="Aparelho", server_default="Aparelho")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class ActivityReminder(Base):
    """Um aviso de uma atividade (lead: "at", "10m", ..., "day8", "eve20").

    next_fire_at é o instante do PRÓXIMO aviso (UTC) já calculado; o agendador só olha esta coluna (indexada).
    next_occurrence é a data original da ocorrência desse aviso.
    """

    __tablename__ = "activity_reminders"
    __table_args__ = (
        UniqueConstraint("activity_id", "lead", name="uq_activity_reminders_activity_lead"),
        CheckConstraint(
            "lead IN ('at','10m','30m','1h','1d','day8','eve20')", name="lead_valid"
        ),
        Index("ix_activity_reminders_next_fire", "next_fire_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    activity_id: Mapped[int] = mapped_column(ForeignKey("activities.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lead: Mapped[str] = mapped_column(String(8))
    next_fire_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    next_occurrence: Mapped[Day | None] = mapped_column(Date, default=None)
    # Erros inesperados seguidos nesta linha (limite e espera crescente em services/reminder_scheduler.py).
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Próxima tentativa depois de um erro. next_fire_at continua sendo o instante do AVISO (não se mexe nele).
    retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    # Instante do aviso já registrado no sino: evita registrar de novo (e recriar item apagado) na repetição.
    sino_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)


class ReminderDelivery(Base):
    """Registro de entrega: um aparelho, uma atividade, uma ocorrência e um aviso. Único no banco (no máximo uma vez)."""

    __tablename__ = "reminder_deliveries"
    __table_args__ = (
        UniqueConstraint(
            "subscription_id", "activity_id", "occurrence_date", "lead", name="uq_reminder_deliveries_once"
        ),
        Index("ix_reminder_deliveries_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("push_subscriptions.id", ondelete="CASCADE"), index=True
    )
    activity_id: Mapped[int] = mapped_column(ForeignKey("activities.id", ondelete="CASCADE"))
    occurrence_date: Mapped[Day] = mapped_column(Date)
    lead: Mapped[str] = mapped_column(String(8))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class Notificacao(Base):
    """Sino de notificações: um item por usuário e ocorrência (dois avisos da mesma ocorrência ficam num item).
    Guarda um retrato da atividade no momento do aviso (título, dia, horário, cor), para o item não quebrar se a
    atividade for movida ou apagada. Apagada a atividade, o item vai junto (cascata)."""

    __tablename__ = "notificacoes"
    __table_args__ = (
        UniqueConstraint("user_id", "activity_id", "occurrence_date", name="uq_notificacoes_ocorrencia"),
        Index("ix_notificacoes_user_fire", "user_id", "fire_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    activity_id: Mapped[int] = mapped_column(ForeignKey("activities.id", ondelete="CASCADE"), index=True)
    occurrence_date: Mapped[Day] = mapped_column(Date)
    day: Mapped[Day] = mapped_column(Date)
    start_time: Mapped[str | None] = mapped_column(String(5), default=None)
    title: Mapped[str] = mapped_column(String(120))
    color: Mapped[str] = mapped_column(String(7), default="#a9c5a0", server_default="#a9c5a0")
    # Atividade repetida (série): a ocorrência entra na URL do clique; item avulso não.
    serie: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Antecedências já registradas neste item ("1h,10m"): o segundo aviso junta-se ao item sem duplicar.
    avisos: Mapped[str] = mapped_column(String(32), default="", server_default="")
    fire_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class SchedulerLease(Base):
    """Trava do agendador no banco: só um processo por vez entrega (vários workers ou CLI não duplicam)."""

    __tablename__ = "scheduler_leases"

    name: Mapped[str] = mapped_column(String(40), primary_key=True)
    owner: Mapped[str | None] = mapped_column(String(64), default=None)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
