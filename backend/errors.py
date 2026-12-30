"""Erros da API. Todo erro sai no mesmo formato:

    {"error": {"code": "VALIDATION_ERROR", "message": "...", "fields": {"campo": "motivo"}}}

Os códigos abaixo são fixos. Novos códigos de domínio entram aqui, com status e mensagem.
"""

import logging

from flask import Flask, jsonify
from flask_wtf.csrf import CSRFError
from werkzeug.exceptions import HTTPException

logger = logging.getLogger(__name__)

UNAUTHENTICATED = "UNAUTHENTICATED"
INVALID_CREDENTIALS = "INVALID_CREDENTIALS"
FORBIDDEN = "FORBIDDEN"
NOT_FOUND = "NOT_FOUND"
METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED"
CSRF_INVALID = "CSRF_INVALID"
VALIDATION_ERROR = "VALIDATION_ERROR"
WRONG_PASSWORD = "WRONG_PASSWORD"
INVITE_INVALID = "INVITE_INVALID"
INVITE_NOT_PENDING = "INVITE_NOT_PENDING"
EMAIL_TAKEN = "EMAIL_TAKEN"
PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE"
UNSUPPORTED_MEDIA_TYPE = "UNSUPPORTED_MEDIA_TYPE"
RATE_LIMITED = "RATE_LIMITED"
INTERNAL_ERROR = "INTERNAL_ERROR"
CATEGORY_EXISTS = "CATEGORY_EXISTS"
CATEGORY_LIMIT_REACHED = "CATEGORY_LIMIT_REACHED"
ACTIVITY_LIMIT_REACHED = "ACTIVITY_LIMIT_REACHED"
COLOR_LIMIT_REACHED = "COLOR_LIMIT_REACHED"
NOTE_LIMIT_REACHED = "NOTE_LIMIT_REACHED"
PAGE_STICKER_LIMIT_REACHED = "PAGE_STICKER_LIMIT_REACHED"
TOTP_INVALID = "TOTP_INVALID"
TOTP_REUSED = "TOTP_REUSED"
RECOVERY_CODE_INVALID = "RECOVERY_CODE_INVALID"
TWO_FACTOR_ALREADY_ENABLED = "TWO_FACTOR_ALREADY_ENABLED"
TWO_FACTOR_NOT_ENABLED = "TWO_FACTOR_NOT_ENABLED"
TWO_FACTOR_SETUP_REQUIRED = "TWO_FACTOR_SETUP_REQUIRED"
TWO_FACTOR_PENDING_EXPIRED = "TWO_FACTOR_PENDING_EXPIRED"
TWO_FACTOR_SECRET_UNREADABLE = "TWO_FACTOR_SECRET_UNREADABLE"
PASSKEY_NOT_CONFIGURED = "PASSKEY_NOT_CONFIGURED"
PASSKEY_CHALLENGE_EXPIRED = "PASSKEY_CHALLENGE_EXPIRED"
PASSKEY_INVALID = "PASSKEY_INVALID"
PASSKEY_ALREADY_REGISTERED = "PASSKEY_ALREADY_REGISTERED"
WEATHER_UNAVAILABLE = "WEATHER_UNAVAILABLE"
PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED"
PUSH_UNAVAILABLE = "PUSH_UNAVAILABLE"
PUSH_DEVICE_LIMIT = "PUSH_DEVICE_LIMIT"
RESET_LINK_INVALID = "RESET_LINK_INVALID"
DIARY_LIMIT_REACHED = "DIARY_LIMIT_REACHED"

STATUS_BY_CODE = {
    UNAUTHENTICATED: 401,
    INVALID_CREDENTIALS: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    METHOD_NOT_ALLOWED: 405,
    CSRF_INVALID: 400,
    VALIDATION_ERROR: 400,
    WRONG_PASSWORD: 400,
    INVITE_INVALID: 400,
    INVITE_NOT_PENDING: 409,
    EMAIL_TAKEN: 409,
    PAYLOAD_TOO_LARGE: 413,
    UNSUPPORTED_MEDIA_TYPE: 415,
    RATE_LIMITED: 429,
    INTERNAL_ERROR: 500,
    CATEGORY_EXISTS: 409,
    CATEGORY_LIMIT_REACHED: 409,
    ACTIVITY_LIMIT_REACHED: 409,
    COLOR_LIMIT_REACHED: 409,
    NOTE_LIMIT_REACHED: 409,
    DIARY_LIMIT_REACHED: 409,
    PAGE_STICKER_LIMIT_REACHED: 409,
    WEATHER_UNAVAILABLE: 503,
    TOTP_INVALID: 400,
    TOTP_REUSED: 400,
    RECOVERY_CODE_INVALID: 400,
    TWO_FACTOR_ALREADY_ENABLED: 409,
    TWO_FACTOR_NOT_ENABLED: 409,
    TWO_FACTOR_SETUP_REQUIRED: 409,
    TWO_FACTOR_PENDING_EXPIRED: 401,
    TWO_FACTOR_SECRET_UNREADABLE: 409,
    PASSKEY_NOT_CONFIGURED: 503,
    PASSKEY_CHALLENGE_EXPIRED: 400,
    PASSKEY_INVALID: 400,
    PASSKEY_ALREADY_REGISTERED: 409,
    PASSWORD_CHANGE_REQUIRED: 403,
    PUSH_UNAVAILABLE: 503,
    PUSH_DEVICE_LIMIT: 409,
    RESET_LINK_INVALID: 400,
}

# Mensagens padrão em português (o que o usuário final vê).
DEFAULT_MESSAGES = {
    UNAUTHENTICATED: "Sessão expirada. Entre novamente.",
    INVALID_CREDENTIALS: "E-mail ou senha inválidos.",
    FORBIDDEN: "Você não tem permissão para esta ação.",
    NOT_FOUND: "Recurso não encontrado.",
    METHOD_NOT_ALLOWED: "Método não permitido nesta rota.",
    CSRF_INVALID: "Sessão de segurança expirada. Recarregue a página e tente de novo.",
    VALIDATION_ERROR: "Dados inválidos.",
    RESET_LINK_INVALID: "Este link não vale mais. Peça outro a quem administra o caderno.",
    WRONG_PASSWORD: "Senha atual incorreta.",
    INVITE_INVALID: "Código de convite inválido ou expirado.",
    INVITE_NOT_PENDING: "Este convite já foi usado, expirou ou foi revogado.",
    EMAIL_TAKEN: "Não foi possível concluir o cadastro com este e-mail.",
    PAYLOAD_TOO_LARGE: "Conteúdo grande demais.",
    UNSUPPORTED_MEDIA_TYPE: "Envie o corpo com Content-Type: application/json.",
    RATE_LIMITED: "Muitas tentativas. Aguarde um pouco e tente de novo.",
    INTERNAL_ERROR: "Erro interno. Tente novamente mais tarde.",
    CATEGORY_EXISTS: "Já existe uma categoria com este nome.",
    CATEGORY_LIMIT_REACHED: "Limite de 40 categorias atingido. Exclua uma para criar outra.",
    ACTIVITY_LIMIT_REACHED: "Limite de 20000 atividades atingido.",
    COLOR_LIMIT_REACHED: "Limite de 24 cores salvas atingido. Remova uma para salvar outra.",
    NOTE_LIMIT_REACHED: "Limite de 12 post-its neste dia ou nesta semana. Apague um para criar outro.",
    DIARY_LIMIT_REACHED: "Limite de notas atingido. Neste dia são 20 notas e na conta são 5000. Apague uma para criar outra.",
    PAGE_STICKER_LIMIT_REACHED: "Esta página já tem 20 adesivos. Tire um para colar outro.",
    WEATHER_UNAVAILABLE: "Previsão do tempo indisponível no momento.",
    TOTP_INVALID: "Código inválido. Confira o app autenticador e tente de novo.",
    TOTP_REUSED: "Este código já foi usado. Aguarde o próximo código do app.",
    RECOVERY_CODE_INVALID: "Código de recuperação inválido ou já usado.",
    TWO_FACTOR_ALREADY_ENABLED: "A verificação em duas etapas já está ativa.",
    TWO_FACTOR_NOT_ENABLED: "A verificação em duas etapas não está ativa.",
    TWO_FACTOR_SETUP_REQUIRED: "Gere o QR code primeiro (configurar a verificação em duas etapas).",
    TWO_FACTOR_PENDING_EXPIRED: "A confirmação em duas etapas expirou. Entre novamente.",
    TWO_FACTOR_SECRET_UNREADABLE: "Não foi possível ler o segredo da verificação em duas etapas (a chave do servidor mudou). Desative e ative o 2FA de novo pelo Perfil.",
    PASSKEY_NOT_CONFIGURED: "Passkeys não configuradas no servidor (WEBAUTHN_RP_ID e WEBAUTHN_ORIGINS).",
    PASSKEY_CHALLENGE_EXPIRED: "O desafio da passkey expirou ou já foi usado. Tente de novo.",
    PASSKEY_INVALID: "Não foi possível verificar a passkey. Tente de novo.",
    PASSKEY_ALREADY_REGISTERED: "Esta passkey já está cadastrada.",
    PASSWORD_CHANGE_REQUIRED: "Troque a senha temporária antes de continuar.",
    PUSH_UNAVAILABLE: "Lembretes por push indisponíveis neste servidor.",
    PUSH_DEVICE_LIMIT: "Limite de aparelhos com lembretes atingido. Remova um aparelho para adicionar outro.",
}


class ApiError(Exception):
    """Erro esperado da API. Vira resposta JSON no formato padrão."""

    def __init__(self, code: str, message: str | None = None, fields: dict[str, str] | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.status = STATUS_BY_CODE[code]
        self.message = message or DEFAULT_MESSAGES[code]
        self.fields = fields


def error_payload(code: str, message: str, fields: dict[str, str] | None = None) -> dict:
    """Monta o corpo de erro no formato padrão."""
    body: dict = {"code": code, "message": message}
    if fields:
        body["fields"] = fields
    return {"error": body}


def register_error_handlers(app: Flask) -> None:
    """Registra os handlers que transformam exceções em JSON padrão."""

    @app.errorhandler(ApiError)
    def handle_api_error(exc: ApiError):
        return jsonify(error_payload(exc.code, exc.message, exc.fields)), exc.status

    @app.errorhandler(CSRFError)
    def handle_csrf_error(_exc: CSRFError):
        return jsonify(error_payload(CSRF_INVALID, DEFAULT_MESSAGES[CSRF_INVALID])), 400

    @app.errorhandler(HTTPException)
    def handle_http_error(exc: HTTPException):
        status = exc.code or 500
        if status == 404:
            code = NOT_FOUND
        elif status == 405:
            code = METHOD_NOT_ALLOWED
        elif status == 413:
            code = PAYLOAD_TOO_LARGE
        elif status == 429:
            code = RATE_LIMITED
        else:
            code = INTERNAL_ERROR if status >= 500 else VALIDATION_ERROR
        return jsonify(error_payload(code, DEFAULT_MESSAGES[code])), status

    @app.errorhandler(Exception)
    def handle_unexpected_error(exc: Exception):
        # Stack completo só no log do servidor. O cliente recebe mensagem genérica.
        logger.exception("Erro não tratado: %s", exc)
        return jsonify(error_payload(INTERNAL_ERROR, DEFAULT_MESSAGES[INTERNAL_ERROR])), 500
