"""Passkeys (WebAuthn, py_webauthn): login sem senha por digital/Face ID. Rotas em routes/auth.py.

Adaptado de um projeto próprio anterior. Diferenças: cadastro e remoção pedem a senha (reautenticação).

- Cadastro: exige login. Login: anônimo, sem e-mail (a passkey escolhida identifica o usuário).
- Desafio (challenge): guardado na sessão do Flask por 5 min e de uso único (apagado ao ser lido, mesmo se a
  verificação falhar). Cadastro e login usam chaves de sessão separadas.
- RP ID e origens vêm de WEBAUTHN_RP_ID / WEBAUTHN_ORIGINS. Sem eles, os endpoints respondem 503 PASSKEY_NOT_CONFIGURED.
- Login por passkey NÃO pede TOTP: a passkey já é a verificação do usuário (biometria no aparelho).
  A abertura de sessão é a mesma do login comum (services/auth_service.start_session), e a rota descarta o 2FA pendente.
- A passkey fica presa ao RP ID (domínio): trocar o domínio invalida os cadastros.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

import sqlalchemy as sa
from flask import current_app, session
from sqlalchemy.exc import IntegrityError
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    AuthenticatorTransport,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from domain import clock
from services import single_use
from errors import (
    INVALID_CREDENTIALS,
    NOT_FOUND,
    PASSKEY_ALREADY_REGISTERED,
    PASSKEY_CHALLENGE_EXPIRED,
    PASSKEY_INVALID,
    PASSKEY_NOT_CONFIGURED,
    VALIDATION_ERROR,
    ApiError,
)
from extensions import db
from models import Passkey, User

CHALLENGE_TTL_SECONDS = 300
REGISTER_KEY = "passkey_reg"
LOGIN_KEY = "passkey_auth"
MAX_PASSKEYS_PER_USER = 10
DEFAULT_NAME = "Meu aparelho"
_VALID_TRANSPORTS = {t.value for t in AuthenticatorTransport}
# Falhas de parsing/verificação da biblioteca (e de base64 malformado) viram erro de validação, nunca 500.
_VERIFY_ERRORS = (WebAuthnException, ValueError, KeyError, TypeError, AttributeError)


def _invalid_login() -> ApiError:
    """Mesma resposta do login por senha: não revela se a credencial existe."""
    return ApiError(INVALID_CREDENTIALS)


def relying_party() -> tuple[str, list[str]]:
    """(RP ID, origens) configurados. Sem um dos dois, a passkey não funciona: 503 em vez de derrubar o app."""
    rp_id = current_app.config.get("WEBAUTHN_RP_ID")
    origins = list(current_app.config.get("WEBAUTHN_ORIGINS") or [])
    if not rp_id or not origins:
        raise ApiError(PASSKEY_NOT_CONFIGURED)
    return rp_id, origins


# --- desafio na sessão -----------------------------------------------------------


def _store_challenge(key: str, challenge: bytes, uid: int | None) -> None:
    session.permanent = True
    session[key] = {
        "c": bytes_to_base64url(challenge),
        "uid": uid,
        "exp": int(clock.utc_now().timestamp()) + CHALLENGE_TTL_SECONDS,
    }


def _take_challenge(key: str, uid: int | None) -> tuple[bytes, datetime] | None:
    """Lê e APAGA o desafio da sessão. Devolve (desafio, expiração), ou None se ausente, expirado ou de outro usuário.

    A sessão é do cliente (cookie reenviável): o uso único de verdade é registrado em services/single_use.py.
    """
    stored = session.pop(key, None)
    if not isinstance(stored, dict) or stored.get("uid") != uid:
        return None
    exp = int(stored.get("exp", 0))
    if int(clock.utc_now().timestamp()) >= exp or not isinstance(stored.get("c"), str):
        return None
    try:
        challenge = base64url_to_bytes(stored["c"])
    except _VERIFY_ERRORS:
        return None
    return challenge, datetime.fromtimestamp(exp, tz=timezone.utc)


def _consume_challenge(kind: str, challenge: bytes, expires_at: datetime) -> bool:
    """Registra o desafio como usado. False se já tinha sido usado (cookie reenviado ou corrida)."""
    return single_use.consume(f"{kind}:{bytes_to_base64url(challenge)}", expires_at)


# --- transports e serialização ---------------------------------------------------


def _transports_csv(raw: Any) -> str | None:
    if not isinstance(raw, list):
        return None
    values = sorted({item for item in raw if isinstance(item, str) and item in _VALID_TRANSPORTS})
    return ",".join(values) or None


def _transports_list(csv: str | None) -> list[AuthenticatorTransport]:
    return [AuthenticatorTransport(item) for item in (csv or "").split(",") if item in _VALID_TRANSPORTS]


def _response_transports(credential: dict[str, Any]) -> str | None:
    response = credential.get("response")
    return _transports_csv(response.get("transports")) if isinstance(response, dict) else None


def _iso(value: datetime | None) -> str | None:
    """ISO 8601 com fuso. SQLite devolve datetime sem tzinfo, então assume UTC."""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def passkey_json(passkey: Passkey) -> dict[str, Any]:
    """Dados públicos de uma passkey. A chave pública e o contador nunca saem da API."""
    return {
        "id": passkey.id,
        "name": passkey.name,
        "created_at": _iso(passkey.created_at),
        "last_used_at": _iso(passkey.last_used_at),
    }


def _display_name(user: User) -> str:
    """Nome que o navegador mostra no cadastro: nome completo, ou o e-mail se não houver nome."""
    return " ".join(part for part in (user.first_name, user.last_name) if part) or user.email


# --- cadastro ---------------------------------------------------------------------


def registration_options(user: User) -> str:
    """PublicKeyCredentialCreationOptions em JSON. Guarda o desafio na sessão."""
    rp_id, _ = relying_party()
    excluded = [
        PublicKeyCredentialDescriptor(
            id=base64url_to_bytes(passkey.credential_id),
            transports=_transports_list(passkey.transports) or None,
        )
        for passkey in user.passkeys
    ]
    options = generate_registration_options(
        rp_id=rp_id,
        rp_name=current_app.config["WEBAUTHN_RP_NAME"],
        user_id=f"u{user.id}".encode("utf-8"),  # estável por usuário (o navegador usa para agrupar as passkeys)
        user_name=user.email,
        user_display_name=_display_name(user),
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.REQUIRED,
            require_resident_key=True,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=excluded,
    )
    _store_challenge(REGISTER_KEY, options.challenge, user.id)
    return options_to_json(options)


def register(user: User, credential: dict[str, Any], name: str | None) -> Passkey:
    """Verifica a credencial de cadastro e grava a passkey. O desafio é consumido mesmo se falhar."""
    rp_id, origins = relying_party()
    taken = _take_challenge(REGISTER_KEY, user.id)
    if taken is None:
        raise ApiError(PASSKEY_CHALLENGE_EXPIRED)
    challenge, expires_at = taken
    if not _consume_challenge("passkey-reg", challenge, expires_at):
        raise ApiError(PASSKEY_CHALLENGE_EXPIRED)
    if len(user.passkeys) >= MAX_PASSKEYS_PER_USER:
        raise ApiError(
            VALIDATION_ERROR,
            f"Limite de {MAX_PASSKEYS_PER_USER} passkeys por conta. Remova uma antes de cadastrar outra.",
            fields={"passkey": f"Limite de {MAX_PASSKEYS_PER_USER} passkeys atingido."},
        )
    try:
        verified = verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origins,
            require_user_verification=True,
        )
    except _VERIFY_ERRORS:
        raise ApiError(PASSKEY_INVALID) from None

    passkey = Passkey(
        user_id=user.id,
        credential_id=bytes_to_base64url(verified.credential_id),
        public_key=verified.credential_public_key,
        sign_count=verified.sign_count,
        transports=_response_transports(credential),
        name=(name or "").strip() or DEFAULT_NAME,
        created_at=clock.utc_now(),
    )
    db.session.add(passkey)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError(PASSKEY_ALREADY_REGISTERED) from None
    return passkey


def delete(user: User, passkey_id: int) -> None:
    """Remove uma passkey do próprio usuário. Passkey de outro usuário é 404 (não revela que existe)."""
    passkey = db.session.scalar(
        sa.select(Passkey).where(Passkey.id == passkey_id, Passkey.user_id == user.id)
    )
    if passkey is None:
        raise ApiError(NOT_FOUND, "Passkey não encontrada.")
    db.session.delete(passkey)
    db.session.commit()


# --- login sem senha --------------------------------------------------------------


def login_options() -> str:
    """PublicKeyCredentialRequestOptions em JSON, sem allowCredentials (o navegador oferece as passkeys do aparelho)."""
    rp_id, _ = relying_party()
    options = generate_authentication_options(
        rp_id=rp_id,
        user_verification=UserVerificationRequirement.REQUIRED,
    )
    _store_challenge(LOGIN_KEY, options.challenge, None)
    body = json.loads(options_to_json(options))
    if not body.get("allowCredentials"):
        body.pop("allowCredentials", None)  # lista vazia significaria "qualquer credencial"; o contrato pede a chave ausente
    return json.dumps(body)


def login(credential: dict[str, Any]) -> User:
    """Confere a passkey e devolve o usuário. Qualquer falha de verificação vira o mesmo 401 do login por senha.

    Não abre sessão: quem chama faz a abertura (routes/auth.py, com auth_service.start_session).
    """
    rp_id, origins = relying_party()
    taken = _take_challenge(LOGIN_KEY, None)
    if taken is None:
        raise _invalid_login()
    challenge, expires_at = taken
    if not _consume_challenge("passkey-login", challenge, expires_at):
        raise _invalid_login()  # mesmo 401 do login por senha: cookie reenviado não passa
    raw_id = credential.get("id")
    passkey = None
    if isinstance(raw_id, str) and raw_id:
        passkey = db.session.scalar(sa.select(Passkey).where(Passkey.credential_id == raw_id))
    if passkey is None:
        raise _invalid_login()

    try:
        verified = verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origins,
            credential_public_key=passkey.public_key,
            credential_current_sign_count=passkey.sign_count,
            require_user_verification=True,
        )
    except _VERIFY_ERRORS:
        raise _invalid_login() from None

    new_count = int(verified.new_sign_count)
    # Contador que não sobe é sinal de chave clonada. Zero nos dois lados é normal (autenticador sem contador).
    if new_count < passkey.sign_count or (new_count == passkey.sign_count and new_count > 0):
        raise _invalid_login()

    user = passkey.user
    passkey.sign_count = new_count
    passkey.last_used_at = clock.utc_now()
    db.session.commit()
    return user
