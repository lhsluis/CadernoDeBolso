"""Validação de entrada com pydantic v2.

- Todo corpo passa por um schema com extra="forbid" (campo desconhecido = erro).
- Tipos estritos (strict=True): "1" não vira 1, true não vira 1.
- parse_body() exige Content-Type application/json (415 caso contrário).
"""

import re
from datetime import date
from typing import Annotated, Any, Literal, Type, TypeVar

from flask import request
from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    field_validator,
    model_validator,
)

from domain.emoji import is_single_emoji
from domain.invite_code import normalize_code
from errors import UNSUPPORTED_MEDIA_TYPE, VALIDATION_ERROR, ApiError

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PASSWORD_MIN_LENGTH = 10
PASSWORD_MAX_LENGTH = 128
WEAK_PASSWORD = "weak_password"

Email = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=254)]
Password = Annotated[str, StringConstraints(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)]
FirstName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
LastName = Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)]
WeekStart = Literal[0, 1]  # 0 = domingo, 1 = segunda


def reject_null(value: object) -> object:
    """Em PATCH, campo presente com null não é válido."""
    if value is None:
        raise ValueError("Valor não pode ser nulo.")
    return value


def _check_password_strength(value: str) -> str:
    """Exige minúscula, maiúscula, número e símbolo. Erro: motivo "weak_password"."""
    has_lower = any(c.islower() for c in value)
    has_upper = any(c.isupper() for c in value)
    has_digit = any(c.isdigit() for c in value)
    has_symbol = any(not c.isalnum() and not c.isspace() for c in value)
    if not (has_lower and has_upper and has_digit and has_symbol):
        raise ValueError(WEAK_PASSWORD)
    return value


def _normalize_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not EMAIL_PATTERN.match(cleaned):
        raise ValueError("E-mail inválido.")
    return cleaned


class StrictModel(BaseModel):
    """Base dos schemas: rejeita campos extras e tipos frouxos."""

    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)


class RegisterSchema(StrictModel):
    """Cadastro. Sobrenome é opcional (null vira vazio)."""

    first_name: FirstName
    last_name: LastName = ""
    email: Email
    password: Password
    invite_code: str = Field(max_length=64)

    @field_validator("last_name", mode="before")
    @classmethod
    def last_null_to_empty(cls, value: object) -> object:
        return "" if value is None else value

    @field_validator("email", mode="after")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _normalize_email(value)

    @field_validator("password", mode="after")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _check_password_strength(value)

    @field_validator("invite_code", mode="after")
    @classmethod
    def check_invite_code(cls, value: str) -> str:
        normalized = normalize_code(value)
        if not normalized:
            raise ValueError("Código de convite inválido.")
        return normalized


class LoginSchema(StrictModel):
    email: Email
    # Sem mínimo aqui: senhas antigas não podem ser recusadas no login.
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)

    @field_validator("email", mode="after")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _normalize_email(value)


class ProfileUpdateSchema(StrictModel):
    """PATCH /auth/me. Campos ausentes não mudam. null não vale, exceto last_name (vira vazio)."""

    first_name: FirstName | None = None
    last_name: LastName | None = None
    week_start: WeekStart | None = None

    @field_validator("first_name", "week_start", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        return reject_null(value)

    @field_validator("last_name", mode="before")
    @classmethod
    def last_null_to_empty(cls, value: object) -> object:
        return "" if value is None else value


class ChangePasswordSchema(StrictModel):
    current_password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)
    new_password: Password

    @field_validator("new_password", mode="after")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return _check_password_strength(value)


class PasswordResetSchema(StrictModel):
    """Uso do link de redefinição: o token e a senha nova (mesma regra de força do cadastro)."""

    token: str = Field(min_length=1, max_length=128)
    new_password: Password

    @field_validator("new_password", mode="after")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return _check_password_strength(value)


class ResetLinkCreateSchema(StrictModel):
    """Admin redefine a senha de outra conta. A senha do admin é a confirmação (sem regra de força, como o login)."""

    email: Email
    admin_password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)

    @field_validator("email", mode="after")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _normalize_email(value)


class InviteCreateSchema(StrictModel):
    count: int = Field(default=1, ge=1, le=20)
    minutes: int = Field(default=10080, ge=5, le=10080)


SchemaT = TypeVar("SchemaT", bound=BaseModel)


def _field_name(error: dict) -> str:
    loc = error.get("loc") or ()
    return str(loc[0]) if loc else "__all__"


def _field_message(error: dict) -> str:
    kind = error.get("type", "")
    if kind == "missing":
        return "Campo obrigatório."
    if kind == "extra_forbidden":
        return "Campo não permitido."
    if kind in {"string_too_short", "string_too_long", "too_long", "too_short"}:
        return "Tamanho inválido."
    if kind in {"int_parsing", "int_type", "string_type", "bool_type", "literal_error"}:
        return "Tipo ou valor inválido."
    if kind == "value_error":
        return str(error.get("ctx", {}).get("error", "Valor inválido."))
    return "Valor inválido."


def parse_body(schema: Type[SchemaT]) -> SchemaT:
    """Lê o JSON da requisição e valida com o schema. Lança ApiError em caso de erro."""
    if not request.is_json:
        raise ApiError(UNSUPPORTED_MEDIA_TYPE)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError(VALIDATION_ERROR, "O corpo deve ser um objeto JSON.")

    try:
        return schema.model_validate(data)
    except ValidationError as exc:
        fields: dict[str, str] = {}
        for error in exc.errors():
            fields.setdefault(_field_name(error), _field_message(error))
        raise ApiError(VALIDATION_ERROR, fields=fields) from None


# --- Caderno (planner): datas, horas, cores e corpos das rotas ----------------

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_PATTERN = r"^([01]\d|2[0-3]):[0-5]\d$"
COLOR_PATTERN = r"^#[0-9a-fA-F]{6}$"
PLANNER_MAX_RANGE_DAYS = 372


def parse_iso_strict_date(raw: object) -> object:
    """Aceita só 'YYYY-MM-DD' em texto. Outros tipos seguem para a checagem de tipo."""
    if isinstance(raw, str):
        if not DATE_PATTERN.match(raw):
            raise ValueError("Data inválida. Use AAAA-MM-DD.")
        try:
            return date.fromisoformat(raw)
        except ValueError:
            raise ValueError("Data inválida. Use AAAA-MM-DD.") from None
    return raw


def _lower_color(value: str) -> str:
    return value.lower()


DateStr = Annotated[date, BeforeValidator(parse_iso_strict_date)]
TimeStr = Annotated[str, StringConstraints(pattern=TIME_PATTERN)]
ColorStr = Annotated[str, StringConstraints(pattern=COLOR_PATTERN), AfterValidator(_lower_color)]
TitleStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
NoteStr = Annotated[str, StringConstraints(max_length=2000)]
CategoryName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


def _check_single_emoji(value: str) -> str:
    if not is_single_emoji(value):
        raise ValueError("Use exatamente um emoji.")
    return value


# Adesivo: um emoji (um grafema, até 64 bytes). Texto comum, HTML e sequências são recusados.
StickerStr = Annotated[str, StringConstraints(strip_whitespace=True, max_length=64), AfterValidator(_check_single_emoji)]
Position = Annotated[int, Field(ge=0, le=1_000_000)]


class RecurrenceIn(StrictModel):
    freq: Literal["daily", "weekly", "monthly", "yearly"]
    interval: int = Field(default=1, ge=1, le=52)
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] = Field(default_factory=list, max_length=7)
    until: DateStr | None = None


class ActivityCreate(StrictModel):
    title: TitleStr
    note: NoteStr = ""
    date: DateStr
    end_date: DateStr | None = None
    start_time: TimeStr | None = None
    end_time: TimeStr | None = None
    category_id: int | None = Field(default=None, gt=0)
    color: ColorStr | None = None
    sticker: StickerStr | None = None
    position: Position | None = None
    recurrence: RecurrenceIn | None = None


class ActivityUpdate(StrictModel):
    """PATCH da série: só o que veio no corpo muda. null limpa os opcionais."""

    title: TitleStr | None = None
    note: NoteStr | None = None
    date: DateStr | None = None
    end_date: DateStr | None = None
    start_time: TimeStr | None = None
    end_time: TimeStr | None = None
    category_id: int | None = Field(default=None, gt=0)
    color: ColorStr | None = None
    sticker: StickerStr | None = None
    position: Position | None = None
    recurrence: RecurrenceIn | None = None

    @field_validator("title", "note", "date", "position", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        return reject_null(value)


class OccurrenceUpdate(StrictModel):
    """Mudança em uma ocorrência. Em start_time, end_time, color e sticker, null volta a herdar da série."""

    title: TitleStr | None = None
    note: NoteStr | None = None
    date: DateStr | None = None
    start_time: TimeStr | None = None
    end_time: TimeStr | None = None
    color: ColorStr | None = None
    sticker: StickerStr | None = None

    @field_validator("title", "note", "date", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        return reject_null(value)


class DoneIn(StrictModel):
    done: bool
    occurrence_date: DateStr | None = None


class CategoryCreate(StrictModel):
    name: CategoryName
    color: ColorStr
    position: Position | None = None


class CategoryUpdate(StrictModel):
    name: CategoryName | None = None
    color: ColorStr | None = None
    position: Position | None = None

    @field_validator("name", "color", "position", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        return reject_null(value)


class ColorIn(StrictModel):
    color: ColorStr


def parse_date_range(args) -> tuple[date, date]:
    """from e to obrigatórios (AAAA-MM-DD), to >= from e no máximo 372 dias."""
    fields: dict[str, str] = {}
    values: dict[str, date] = {}
    for key in ("from", "to"):
        raw = args.get(key, "")
        if not raw:
            fields[key] = "Campo obrigatório."
            continue
        try:
            values[key] = parse_iso_strict_date(raw)
        except ValueError:
            fields[key] = "Data inválida. Use AAAA-MM-DD."
    if not fields:
        start, end = values["from"], values["to"]
        if end < start:
            fields["to"] = "Data final antes da inicial."
        elif (end - start).days + 1 > PLANNER_MAX_RANGE_DAYS:
            fields["to"] = f"Intervalo máximo de {PLANNER_MAX_RANGE_DAYS} dias."
    if fields:
        raise ApiError(VALIDATION_ERROR, fields=fields)
    return values["from"], values["to"]


# --- Post-its e cidade ---------------------------------------------------------


NoteText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
MAX_NOTE_STICKERS = 3


class NoteStickerIn(StrictModel):
    """Adesivo colado no post-it. x e y são frações da área do papel (0 a 1)."""

    emoji: StickerStr
    x: float = Field(ge=0, le=1, allow_inf_nan=False)
    y: float = Field(ge=0, le=1, allow_inf_nan=False)


class NoteCreate(StrictModel):
    scope: Literal["day", "week"]
    date: DateStr
    text: NoteText
    color: ColorStr | None = None
    stickers: list[NoteStickerIn] | None = Field(default=None, max_length=MAX_NOTE_STICKERS)


class NoteUpdate(StrictModel):
    text: NoteText | None = None
    color: ColorStr | None = None
    position: Position | None = None
    date: DateStr | None = None
    stickers: list[NoteStickerIn] | None = Field(default=None, max_length=MAX_NOTE_STICKERS)

    @field_validator("text", "color", "position", "date", "stickers", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        return reject_null(value)


PageTipo = Literal["dia", "semana", "mes", "ano"]
PageRegiao = Literal["cabecalho", "cabecalho-direita", "pagina-direita", "horas", "postits", "mes-grade", "ano-mes-0", "ano-mes-1", "ano-mes-2", "ano-mes-3", "ano-mes-4", "ano-mes-5", "ano-mes-6", "ano-mes-7", "ano-mes-8", "ano-mes-9", "ano-mes-10", "ano-mes-11", "semana-dia-0", "semana-dia-1", "semana-dia-2", "semana-dia-3", "semana-dia-4", "semana-dia-5", "semana-dia-6"]
PageTamanho = Literal["pequeno", "medio", "grande"]
PageFracao = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
PageGiro = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]


class PageStickerCreate(StrictModel):
    """Adesivo solto novo. data é qualquer dia da página (o servidor acha a âncora)."""

    tipo: PageTipo
    data: DateStr
    emoji: StickerStr
    regiao: PageRegiao
    x: PageFracao
    y: PageFracao
    tamanho: PageTamanho = "medio"
    giro: PageGiro = 0


class PageStickerUpdate(StrictModel):
    """Campos que mudam: mover (x, y), tamanho, giro, ordem (trazer para frente) e emoji."""

    regiao: PageRegiao | None = None
    x: PageFracao | None = None
    y: PageFracao | None = None
    tamanho: PageTamanho | None = None
    giro: PageGiro | None = None
    ordem: int | None = Field(default=None, ge=0, le=1_000_000)
    emoji: StickerStr | None = None

    @field_validator("regiao", "x", "y", "tamanho", "giro", "ordem", "emoji", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        return reject_null(value)


class CityPick(StrictModel):
    """Só o id vindo da busca. Coordenadas nunca vêm do cliente."""

    id: int = Field(gt=0)


def parse_city_query(args) -> str:
    term = args.get("q", "").strip()
    if not 2 <= len(term) <= 60:
        raise ApiError(VALIDATION_ERROR, fields={"q": "Use de 2 a 60 caracteres."})
    return term


# --- 2FA (TOTP) e passkeys ----------------------------------------------------------

TOTP_CODE_PATTERN = r"^\d{6}$"


class TwoFactorSetupSchema(StrictModel):
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)


class TwoFactorEnableSchema(StrictModel):
    code: str = Field(pattern=TOTP_CODE_PATTERN)


class TwoFactorProof(StrictModel):
    """Prova de 2FA: um código de 6 dígitos do app OU um código de recuperação (exatamente um)."""

    code: str | None = Field(default=None, pattern=TOTP_CODE_PATTERN)
    recovery_code: str | None = Field(default=None, min_length=1, max_length=32)

    @model_validator(mode="after")
    def check_exactly_one(self):
        if (self.code is None) == (self.recovery_code is None):
            raise ValueError("Envie 'code' (app) ou 'recovery_code' (recuperação), apenas um.")
        return self


class TwoFactorLoginSchema(TwoFactorProof):
    pass


class TwoFactorPasswordProofSchema(TwoFactorProof):
    """Desativar e regenerar códigos: senha atual + prova de 2FA."""

    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)


class PasswordOnlySchema(StrictModel):
    """Reautenticação para cadastrar ou remover passkey."""

    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)


class PasskeyRegisterVerifySchema(StrictModel):
    credential: dict[str, Any]
    name: str | None = Field(default=None, max_length=80)


class PasskeyLoginVerifySchema(StrictModel):
    credential: dict[str, Any]


# --- Lembretes por push -----------------------------------------------------------------


class PushKeysIn(StrictModel):
    p256dh: str = Field(min_length=1, max_length=255)
    auth: str = Field(min_length=1, max_length=64)


class PushSubscribeIn(StrictModel):
    endpoint: str = Field(min_length=1, max_length=1024)
    keys: PushKeysIn
    timezone: str = Field(min_length=1, max_length=64)
    device_name: str = Field(default="Aparelho", max_length=200)


class PushEndpointIn(StrictModel):
    endpoint: str = Field(default="", max_length=1024)


class PushSettingsIn(StrictModel):
    hide_content: bool


class RemindersIn(StrictModel):
    leads: list[str] = Field(default_factory=list, max_length=2)
    # Fuso IANA do navegador: gravado ao salvar um lembrete (o sino não depende de aparelho inscrito).
    timezone: str | None = Field(default=None, max_length=64)



DIARY_TITLE_MAX = 120
DIARY_BODY_MAX = 20000
_LINE_BREAKS = re.compile(r"[\r\n\v\f\x85\u2028\u2029]")


def _normalize_diary_title(value: object) -> object:
    """Quebra de linha vira espaço; sobra das pontas sai. Tamanho é checado depois."""
    if not isinstance(value, str):
        return value
    return _LINE_BREAKS.sub(" ", value).strip()


def _normalize_diary_body(value: object) -> object:
    """Normaliza \\r\\n e \\r para \\n. Linhas em branco e recuos do meio do texto ficam como estão."""
    if not isinstance(value, str):
        return value
    return value.replace("\r\n", "\n").replace("\r", "\n").strip()


DiaryTitle = Annotated[
    str,
    BeforeValidator(_normalize_diary_title),
    StringConstraints(min_length=1, max_length=DIARY_TITLE_MAX),
]
DiaryBody = Annotated[
    str,
    BeforeValidator(_normalize_diary_body),
    StringConstraints(min_length=1, max_length=DIARY_BODY_MAX),
]


class DiaryCreate(StrictModel):
    date: DateStr
    title: DiaryTitle
    body: DiaryBody


class DiaryUpdate(StrictModel):
    date: DateStr | None = None
    title: DiaryTitle | None = None
    body: DiaryBody | None = None

    @field_validator("date", "title", "body", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        return reject_null(value)
