"""Autenticação: login, cadastro por convite, sessão e troca de senha."""

import logging
import secrets
import string
from datetime import timedelta

from flask import request, session
from flask_login import current_user, login_user
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from domain import clock
from domain.clock import utc_now
from errors import EMAIL_TAKEN, INVALID_CREDENTIALS, PASSWORD_CHANGE_REQUIRED, VALIDATION_ERROR, WRONG_PASSWORD, ApiError
from extensions import db
from models import PasswordResetToken, User
from services import invite_service, push_service

# Hash usado quando o e-mail não existe: mantém o tempo de resposta parecido
# com o de um e-mail cadastrado, para não revelar quais contas existem.
_DUMMY_HASH = generate_password_hash("senha-inexistente-para-tempo-constante")
CSRF_SESSION_KEY = "csrf_token"
TEMP_PASSWORD_HOURS = 24
# Log de segurança: eventos de conta (nunca a senha, nem o hash).
security_log = logging.getLogger("caderno.seguranca")
# Com troca obrigatória, a API só aceita estas rotas (método, caminho). O resto responde PASSWORD_CHANGE_REQUIRED.
_ROTAS_COM_TROCA_PENDENTE = {
    ("GET", "/api/v1/auth/me"),
    ("GET", "/api/v1/auth/csrf"),
    ("POST", "/api/v1/auth/change-password"),
    ("POST", "/api/v1/auth/logout"),
    ("POST", "/api/v1/auth/password-reset"),
}


def load_user(user_id: str) -> User | None:
    """user_loader do Flask-Login. Recusa a sessão se session_version não bater."""
    try:
        uid = int(user_id)
    except (TypeError, ValueError):
        return None
    user = db.session.get(User, uid)
    if user is None:
        return None
    if session.get("sv") != user.session_version:
        return None
    if temp_password_expired(user):
        return None
    return user


def temp_password_expired(user: User) -> bool:
    """Senha temporária vencida: a conta fica sem sessão válida até um novo reset pelo administrador."""
    if not user.must_change_password or user.temp_password_until is None:
        return False
    return clock.as_utc(user.temp_password_until) <= utc_now()


def authenticate(email: str, password: str) -> User:
    """Confere e-mail e senha. Mensagem genérica em qualquer falha."""
    user = db.session.scalar(select(User).where(User.email == email))
    stored_hash = user.password_hash if user else _DUMMY_HASH
    password_ok = check_password_hash(stored_hash, password)
    if user is None or not password_ok:
        raise ApiError(INVALID_CREDENTIALS)
    if temp_password_expired(user):
        # Mesma mensagem genérica: não revela que a conta existe nem que a senha temporária venceu.
        raise ApiError(INVALID_CREDENTIALS)
    return user


def start_session(user: User) -> None:
    """Abre a sessão: limpa o que havia antes (evita sessão herdada) e grava a versão atual.

    O token CSRF é mantido: o front não precisa buscar outro depois de logar.
    """
    csrf_token = session.get(CSRF_SESSION_KEY)
    session.clear()
    if csrf_token:
        session[CSRF_SESSION_KEY] = csrf_token
    if temp_password_expired(user):
        raise ApiError(INVALID_CREDENTIALS)
    session.permanent = True
    session["sv"] = user.session_version
    login_user(user, remember=False)


def register_user(email: str, password: str, invite_code: str, first_name: str, last_name: str = "") -> User:
    """Cria o usuário e consome o convite na mesma transação.

    E-mail repetido falha no flush, antes do consumo do convite. Qualquer falha
    faz rollback total: o convite continua disponível.
    """
    user = User(
        email=email,
        password_hash=generate_password_hash(password),
        first_name=first_name,
        last_name=last_name,
        created_at=utc_now(),
    )
    db.session.add(user)
    try:
        db.session.flush()  # gera o id e checa e-mail único
        invite_service.consume(invite_code, user.id)
    except IntegrityError:
        db.session.rollback()
        raise ApiError(EMAIL_TAKEN) from None
    except ApiError:
        db.session.rollback()
        raise
    db.session.commit()
    return user


def change_password(user: User, current_password: str, new_password: str) -> None:
    """Troca a senha e incrementa session_version: as outras sessões caem.

    A sessão atual é atualizada para continuar válida. Se a troca era obrigatória (senha temporária),
    a senha nova não pode ser a temporária, e a marca é desligada.
    """
    if not check_password_hash(user.password_hash, current_password):
        raise ApiError(WRONG_PASSWORD)
    if user.must_change_password and check_password_hash(user.password_hash, new_password):
        raise ApiError(
            VALIDATION_ERROR,
            "A nova senha não pode ser igual à senha temporária.",
            fields={"new_password": "Escolha uma senha diferente da temporária."},
        )
    user.password_hash = generate_password_hash(new_password)
    user.session_version += 1
    push_service.forget_devices(user.id)  # aparelhos com lembrete saem: a conta mudou de senha
    apagar_links_pendentes(user.id)
    if user.must_change_password:
        user.must_change_password = False
        user.temp_password_until = None
        security_log.info("troca de senha temporária concluída (usuario id=%s)", user.id)
    db.session.commit()
    session["sv"] = user.session_version


def enforce_password_change() -> None:
    """before_request da API: com troca obrigatória pendente, só as rotas de _ROTAS_COM_TROCA_PENDENTE passam."""
    if not request.path.startswith("/api/"):
        return None
    if not current_user.is_authenticated:
        return None
    user = current_user._get_current_object()
    if not user.must_change_password:
        return None
    if (request.method, request.path) in _ROTAS_COM_TROCA_PENDENTE:
        return None
    raise ApiError(PASSWORD_CHANGE_REQUIRED)


_ALFABETO_SENHA = {
    "minuscula": string.ascii_lowercase,
    "maiuscula": string.ascii_uppercase,
    "numero": string.digits,
    "simbolo": "!@#$%&*+-=?",
}


def generate_temporary_password(tamanho: int = 16) -> str:
    """Senha temporária forte (secrets): tem minúscula, maiúscula, número e símbolo, como exige o cadastro."""
    todos = "".join(_ALFABETO_SENHA.values())
    while True:
        senha = [secrets.choice(grupo) for grupo in _ALFABETO_SENHA.values()]
        senha += [secrets.choice(todos) for _ in range(tamanho - len(senha))]
        # Embaralha com o próprio gerador seguro.
        for i in range(len(senha) - 1, 0, -1):
            j = secrets.randbelow(i + 1)
            senha[i], senha[j] = senha[j], senha[i]
        texto = "".join(senha)
        if not any(c in string.whitespace for c in texto):
            return texto


def check_current_password(user: User, password: str) -> None:
    """Reautenticação: a senha atual precisa bater (mesmo erro da troca de senha)."""
    if not check_password_hash(user.password_hash, password):
        raise ApiError(WRONG_PASSWORD)


def apagar_links_pendentes(user_id: int) -> None:
    """Apaga os links de redefinição ainda não usados da conta. Não faz commit (o chamador faz)."""
    db.session.execute(
        delete(PasswordResetToken).where(PasswordResetToken.user_id == user_id, PasswordResetToken.used_at.is_(None))
    )


def reset_password_by_admin(user: User) -> str:
    """Redefine a senha pelo CLI (`flask user reset-password`). Devolve a senha temporária em texto, só para mostrar uma vez.

    Encerra as sessões (session_version), marca a troca obrigatória e a validade de 24 h.
    Não mexe em 2FA nem em passkeys. Invalida os links de redefinição pendentes da conta. Grava o commit no fim.
    """
    temporaria = generate_temporary_password()
    user.password_hash = generate_password_hash(temporaria)
    user.session_version += 1
    push_service.forget_devices(user.id)  # senha redefinida: os aparelhos desta conta deixam de receber lembretes
    user.must_change_password = True
    user.temp_password_until = utc_now() + timedelta(hours=TEMP_PASSWORD_HOURS)
    apagar_links_pendentes(user.id)
    db.session.commit()
    security_log.warning(
        "senha redefinida pelo administrador (usuario id=%s); sessões encerradas; senha temporária válida por %s h",
        user.id,
        TEMP_PASSWORD_HOURS,
    )
    return temporaria


def update_profile(user: User, changes: dict) -> None:
    """Grava só os campos enviados (first_name, last_name, week_start)."""
    for field in ("first_name", "last_name", "week_start"):
        if field in changes:
            setattr(user, field, changes[field])
    db.session.commit()
