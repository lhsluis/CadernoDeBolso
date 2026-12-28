"""2FA (TOTP) opcional por usuário: setup, ativação, desativação, códigos de recuperação e login em duas etapas.

- Segredo em users.totp_secret, cifrado (services/totp_crypto.py). Trocar a SECRET_KEY invalida o segredo.
- Consumo atômico: o passo do TOTP e o código de recuperação são marcados com um UPDATE condicional.
  Mesmo código duas vezes (inclusive em requisições simultâneas) só vale uma vez.
- Códigos de recuperação: 10 por usuário, só o hash é guardado, uso único.
- Limite por usuário: PENDING_MAX_FAILURES ... TOTP_MAX_FAILURES erros seguidos bloqueiam as provas do 2FA por
  TOTP_LOCK_MINUTES (além do limite por IP da rota). Sucesso zera o contador.
- Login em duas etapas: a senha correta não abre sessão. Guarda um estado pendente na sessão (5 min) que só a
  etapa 2 consome. Sem sessão do Flask-Login, nenhuma rota protegida responde.
- Ativar, desativar e trocar a senha incrementam session_version: só a sessão atual continua válida.
"""

import secrets
from datetime import datetime, timedelta, timezone

import pyotp
from flask import current_app, session
from sqlalchemy import delete, select, update
from werkzeug.security import check_password_hash, generate_password_hash

from domain import clock
from errors import (
    RATE_LIMITED,
    RECOVERY_CODE_INVALID,
    TOTP_INVALID,
    TOTP_REUSED,
    TWO_FACTOR_ALREADY_ENABLED,
    TWO_FACTOR_NOT_ENABLED,
    TWO_FACTOR_PENDING_EXPIRED,
    TWO_FACTOR_SECRET_UNREADABLE,
    TWO_FACTOR_SETUP_REQUIRED,
    WRONG_PASSWORD,
    ApiError,
)
from extensions import db
from models import RecoveryCode, User
from services import auth_service, single_use, totp_crypto

TOTP_ISSUER = "Caderno de Bolso"
TOTP_INTERVAL = 30  # segundos por código
TOTP_VALID_WINDOW = 1  # aceita o passo anterior e o seguinte (±30 s)
RECOVERY_CODE_COUNT = 10
RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # sem I, L, O, 0 e 1
RECOVERY_CODE_LENGTH = 8  # exibido como XXXX-XXXX
PENDING_KEY = "tfa_pending"
PENDING_TTL_SECONDS = 300


# --- helpers ---------------------------------------------------------------------


def _check_password(user: User, password: str) -> None:
    if not check_password_hash(user.password_hash, password):
        raise ApiError(WRONG_PASSWORD)


def _matching_step(secret: str, code: str) -> int | None:
    """Passo de 30 s que bate com o código (dentro da janela), ou None."""
    totp = pyotp.TOTP(secret, interval=TOTP_INTERVAL)
    current = int(clock.utc_now().timestamp()) // TOTP_INTERVAL
    for offset in range(-TOTP_VALID_WINDOW, TOTP_VALID_WINDOW + 1):
        step = current + offset
        if secrets.compare_digest(totp.at(step * TOTP_INTERVAL), code):
            return step
    return None


def _read_secret(user: User) -> str:
    """Segredo em texto puro. Se a SECRET_KEY mudou, a chave não bate: erro claro, não 500."""
    try:
        return totp_crypto.decrypt(user.totp_secret)
    except (totp_crypto.InvalidToken, ValueError):
        raise ApiError(TWO_FACTOR_SECRET_UNREADABLE) from None


def _consume_totp(user: User, code: str) -> None:
    """Confere o código do app e marca o passo como usado, em um UPDATE condicional (atômico)."""
    step = _matching_step(_read_secret(user), code)
    if step is None:
        raise ApiError(TOTP_INVALID)
    result = db.session.execute(
        update(User)
        .where(
            User.id == user.id,
            (User.totp_last_used_step.is_(None)) | (User.totp_last_used_step < step),
        )
        .values(totp_last_used_step=step)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise ApiError(TOTP_REUSED)
    user.totp_last_used_step = step


def _normalize_recovery(raw: str) -> str:
    return "".join(ch for ch in raw.upper() if ch.isalnum())


def _consume_recovery(user: User, raw: str) -> None:
    """Confere um código de recuperação não usado e marca como usado (UPDATE condicional)."""
    compact = _normalize_recovery(raw)
    rows = db.session.scalars(
        select(RecoveryCode).where(RecoveryCode.user_id == user.id, RecoveryCode.used_at.is_(None))
    ).all()
    for row in rows:
        if check_password_hash(row.code_hash, compact):
            result = db.session.execute(
                update(RecoveryCode)
                .where(RecoveryCode.id == row.id, RecoveryCode.used_at.is_(None))
                .values(used_at=clock.utc_now())
                .execution_options(synchronize_session=False)
            )
            if result.rowcount == 1:
                return
    raise ApiError(RECOVERY_CODE_INVALID)


def _lock_status(user: User) -> None:
    locked_until = user.totp_locked_until
    if locked_until is not None:
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)
        if clock.utc_now() < locked_until:
            raise ApiError(RATE_LIMITED, "Muitas tentativas de código. Aguarde alguns minutos e tente de novo.")


def _register_failure(user: User) -> None:
    """Conta uma tentativa errada do usuário. Ao atingir o máximo, bloqueia. Não faz commit."""
    db.session.execute(
        update(User).where(User.id == user.id).values(totp_fail_count=User.totp_fail_count + 1)
        .execution_options(synchronize_session=False)
    )
    db.session.refresh(user, ["totp_fail_count"])
    if user.totp_fail_count >= current_app.config["TOTP_MAX_FAILURES"]:
        user.totp_fail_count = 0
        user.totp_locked_until = clock.utc_now() + timedelta(minutes=current_app.config["TOTP_LOCK_MINUTES"])


def verify_proof(user: User, code: str | None, recovery_code: str | None) -> None:
    """Confere a prova de 2FA (código do app OU código de recuperação). Erro conta no limite do usuário.

    Em erro, o contador é gravado antes de a exceção sair (quem chama não faz commit em erro).
    """
    _lock_status(user)
    try:
        if code is not None:
            _consume_totp(user, code)
        else:
            _consume_recovery(user, recovery_code or "")
    except ApiError as exc:
        if exc.code == TWO_FACTOR_SECRET_UNREADABLE:
            raise  # problema do servidor, não tentativa errada
        _register_failure(user)
        db.session.commit()
        raise
    user.totp_fail_count = 0
    user.totp_locked_until = None


def _new_recovery_codes(user: User) -> list[str]:
    """Substitui os códigos de recuperação. Devolve os códigos em texto (só agora). Não faz commit."""
    db.session.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    compacts: set[str] = set()
    while len(compacts) < RECOVERY_CODE_COUNT:
        compacts.add("".join(secrets.choice(RECOVERY_ALPHABET) for _ in range(RECOVERY_CODE_LENGTH)))
    for compact in compacts:
        db.session.add(RecoveryCode(user_id=user.id, code_hash=generate_password_hash(compact)))
    return [f"{c[:4]}-{c[4:]}" for c in sorted(compacts)]


def _clear_two_factor(user: User) -> None:
    db.session.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    user.totp_secret = None
    user.totp_enabled = False
    user.totp_enabled_at = None
    user.totp_last_used_step = None
    user.totp_fail_count = 0
    user.totp_locked_until = None


def _bump_session_version(user: User) -> None:
    """Derruba as outras sessões. A sessão atual é atualizada para continuar válida."""
    user.session_version += 1
    session["sv"] = user.session_version


# --- configuração ------------------------------------------------------------------


def start_setup(user: User, password: str) -> dict:
    """Gera um segredo pendente (ainda inativo). Exige a senha. Devolve o segredo e a URI otpauth."""
    _check_password(user, password)
    if user.totp_enabled:
        raise ApiError(TWO_FACTOR_ALREADY_ENABLED)
    secret = pyotp.random_base32()
    user.totp_secret = totp_crypto.encrypt(secret)  # cifrado em repouso
    db.session.commit()
    uri = pyotp.TOTP(secret, interval=TOTP_INTERVAL).provisioning_uri(name=user.email, issuer_name=TOTP_ISSUER)
    return {"secret": secret, "otpauth_uri": uri}


def enable(user: User, code: str) -> list[str]:
    """Confirma o segredo pendente com um código do app e ativa o 2FA. Devolve os códigos de recuperação."""
    if user.totp_enabled:
        raise ApiError(TWO_FACTOR_ALREADY_ENABLED)
    if not user.totp_secret:
        raise ApiError(TWO_FACTOR_SETUP_REQUIRED)
    verify_proof(user, code, None)
    user.totp_enabled = True
    user.totp_enabled_at = clock.utc_now()
    codes = _new_recovery_codes(user)
    _bump_session_version(user)
    db.session.commit()
    return codes


def force_disable(user: User) -> bool:
    """Desativa o 2FA sem senha nem código (só o CLI `flask user disable-2fa`). False se já estava inativo."""
    if not user.totp_enabled and not user.totp_secret:
        return False
    _clear_two_factor(user)
    user.session_version += 1
    db.session.commit()
    return True


def disable(user: User, password: str, code: str | None, recovery_code: str | None) -> None:
    _check_password(user, password)
    if not user.totp_enabled:
        raise ApiError(TWO_FACTOR_NOT_ENABLED)
    verify_proof(user, code, recovery_code)
    _clear_two_factor(user)
    _bump_session_version(user)
    db.session.commit()


def regenerate_recovery_codes(user: User, password: str, code: str | None, recovery_code: str | None) -> list[str]:
    _check_password(user, password)
    if not user.totp_enabled:
        raise ApiError(TWO_FACTOR_NOT_ENABLED)
    verify_proof(user, code, recovery_code)
    codes = _new_recovery_codes(user)
    db.session.commit()
    return codes


# --- login em duas etapas -------------------------------------------------------------


def _pending_token(nonce: str) -> str:
    return f"tfa-pending:{nonce}"


def start_pending(user: User) -> None:
    """Guarda o estado pendente após a senha correta. Não abre sessão de login.

    O nonce é de uso único: o estado só vale uma vez, mesmo que o cookie seja reenviado (ver services/single_use.py).
    """
    session.permanent = True
    session[PENDING_KEY] = {
        "uid": user.id,
        "sv": user.session_version,
        "exp": int(clock.utc_now().timestamp()) + PENDING_TTL_SECONDS,
        "nonce": secrets.token_urlsafe(24),
    }


def _load_pending() -> dict:
    pending = session.get(PENDING_KEY)
    if (
        not isinstance(pending, dict)
        or not isinstance(pending.get("nonce"), str)
        or int(clock.utc_now().timestamp()) >= int(pending.get("exp", 0))
    ):
        session.pop(PENDING_KEY, None)
        raise ApiError(TWO_FACTOR_PENDING_EXPIRED)
    return pending


def complete_login(code: str | None, recovery_code: str | None) -> User:
    """Etapa 2: confere a prova e abre a sessão.

    Erro de código conta no limite do usuário e não gasta o estado pendente (o usuário pode digitar de novo).
    Acerto consome o estado pendente no servidor: cookie reenviado com um código novo não abre outra sessão.
    """
    pending = _load_pending()
    token = _pending_token(pending["nonce"])
    if single_use.is_used(token):
        session.pop(PENDING_KEY, None)
        raise ApiError(TWO_FACTOR_PENDING_EXPIRED)
    user = db.session.get(User, pending["uid"])
    if user is None or not user.totp_enabled or user.session_version != pending["sv"]:
        session.pop(PENDING_KEY, None)
        raise ApiError(TWO_FACTOR_PENDING_EXPIRED)
    verify_proof(user, code, recovery_code)
    expires_at = datetime.fromtimestamp(int(pending["exp"]), tz=timezone.utc)
    if not single_use.consume(token, expires_at):  # gravado junto com o código consumido; corrida perde aqui
        session.pop(PENDING_KEY, None)
        raise ApiError(TWO_FACTOR_PENDING_EXPIRED)
    session.pop(PENDING_KEY, None)
    auth_service.start_session(user)
    return user
