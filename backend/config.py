"""Configuração da aplicação por ambiente (variável APP_ENV).

- Config: valores comuns.
- DevelopmentConfig: SQLite local, CORS do Vite, chave fixa com aviso.
- ProductionConfig: exige SECRET_KEY forte (validate()), cookies Secure.
- TestingConfig: SQLite em memória, CSRF ligado, rate limit desligado.
"""

import os
import warnings
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

# Chave usada só em desenvolvimento quando SECRET_KEY não está definida.
DEV_FALLBACK_KEY = "dev-only-insecure-key-troque-antes-de-producao"
MIN_SECRET_KEY_LENGTH = 32
DEFAULT_FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"


def _env_bool(name: str, default: bool) -> bool:
    """Lê uma variável booleana do ambiente (true/false, 1/0, yes/no, on/off)."""
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_list(name: str, default: str) -> list[str]:
    """Lê uma lista separada por vírgula do ambiente."""
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


class Config:
    """Valores comuns a todos os ambientes."""

    APP_ENV = "development"
    DEBUG = False
    TESTING = False

    SECRET_KEY = os.environ.get("SECRET_KEY", "")

    SQLALCHEMY_DATABASE_URI = os.environ.get("DATABASE_URL") or (
        f"sqlite:///{BASE_DIR / 'instance' / 'app.db'}"
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Limite global de corpo: 16 KB.
    MAX_CONTENT_LENGTH = 16 * 1024

    # Sessão e cookies: HttpOnly, SameSite=Lax, Secure conforme ambiente. Sem remember cookie.
    # Nome próprio: em localhost o cookie "session" é compartilhado entre portas (outro app derrubaria o login).
    SESSION_COOKIE_NAME = "caderno_session"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = _env_bool("SESSION_COOKIE_SECURE", False)
    PERMANENT_SESSION_LIFETIME = timedelta(days=30)

    # CSRF: token enviado no cabeçalho X-CSRFToken.
    WTF_CSRF_ENABLED = True
    WTF_CSRF_HEADERS = ["X-CSRFToken"]
    # Em HTTPS o Flask-WTF exige o Referer, e o site envia Referrer-Policy: no-referrer (o navegador não manda).
    # Por isso a checagem de origem em HTTPS fica em csrf_origin.py (cabeçalho Origin, ou Referer se faltar Origin).
    # A proteção continua pelo token ligado à sessão, em cabeçalho próprio, e pelo cookie SameSite=Lax.
    WTF_CSRF_SSL_STRICT = False

    # Rate limit (Flask-Limiter). Memória por padrão (um processo).
    RATELIMIT_ENABLED = True
    RATELIMIT_STORAGE_URI = os.environ.get("RATELIMIT_STORAGE_URI") or "memory://"

    # Proxy reverso: só confiar em X-Forwarded-* quando TRUST_PROXY=true.
    TRUST_PROXY = _env_bool("TRUST_PROXY", False)
    TRUST_PROXY_HOPS = int(os.environ.get("TRUST_PROXY_HOPS") or "1")

    # CORS só é ativado em development (ver app.py).
    CORS_ORIGINS: list[str] = []

    # Passkeys (WebAuthn). A passkey fica presa ao RP ID (domínio): trocar o domínio invalida os cadastros.
    # Sem RP ID e origens, os endpoints de passkey respondem 503 PASSKEY_NOT_CONFIGURED.
    WEBAUTHN_RP_ID = os.environ.get("WEBAUTHN_RP_ID") or None
    WEBAUTHN_RP_NAME = "Caderno de Bolso"
    WEBAUTHN_ORIGINS = _env_list("WEBAUTHN_ORIGINS", "")

    # 2FA (TOTP): limite de tentativas erradas por usuário, além do limite por IP.
    TOTP_MAX_FAILURES = 5
    TOTP_LOCK_MINUTES = 15

    # Previsão do tempo (Open-Meteo). Desligada: busca, cidade e previsão respondem 503.
    WEATHER_ENABLED = _env_bool("WEATHER_ENABLED", True)

    # Lembretes (sino de notificações e campo "Lembrar"): independentes do push. LEMBRETES=false desliga tudo.
    LEMBRETES_ENABLED = _env_bool("LEMBRETES", True)
    # Lembretes por push (Web Push). Ligados só com PUSH_NOTIFICATIONS=true E VAPID_SUBJECT preenchido
    # (contato VAPID: "mailto:..." ou "https://...", nunca o e-mail de um usuário). Sem isso, a interface some.
    VAPID_SUBJECT = os.environ.get("VAPID_SUBJECT", "").strip()
    _SUBJECT_VALIDO = VAPID_SUBJECT.startswith(("mailto:", "https://")) and len(VAPID_SUBJECT) > 10
    # Sem PUSH_NOTIFICATIONS na variável: liga sozinha se houver VAPID_SUBJECT válido. PUSH_NOTIFICATIONS=true
    # sem subject válido sobe com o recurso desligado (create_app avisa no log).
    PUSH_NOTIFICATIONS = _env_bool("PUSH_NOTIFICATIONS", _SUBJECT_VALIDO)
    PUSH_ENABLED = PUSH_NOTIFICATIONS and _SUBJECT_VALIDO
    # Chave privada VAPID: PEM em VAPID_PRIVATE_KEY, ou arquivo em VAPID_KEY_FILE (gerado se não existir).
    VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY", "")
    VAPID_KEY_FILE = os.environ.get("VAPID_KEY_FILE") or str(BASE_DIR / "instance" / "vapid_private.pem")
    # Hosts aceitos para o endpoint de push (sufixo de domínio). Só estes recebem o POST (anti-SSRF).
    PUSH_ALLOWED_HOSTS = _env_list(
        "PUSH_ALLOWED_HOSTS",
        "fcm.googleapis.com,updates.push.services.mozilla.com,web.push.apple.com,notify.windows.com",
    )
    PUSH_MAX_DEVICES = int(os.environ.get("PUSH_MAX_DEVICES") or "10")
    # Intervalo do agendador em segundos (15 a 120). Só roda com PUSH_ENABLED e fora dos testes.
    PUSH_TICK_SECONDS = int(os.environ.get("PUSH_TICK_SECONDS") or "30")
    # PUSH_SCHEDULER=false: este processo não roda o agendador (ex.: um processo só para CLI ou testes manuais).
    PUSH_SCHEDULER = _env_bool("PUSH_SCHEDULER", True)

    # Build da SPA (Vite). Se a pasta existir, a API também serve o front (ver app.py).
    FRONTEND_DIST = os.environ.get("FRONTEND_DIST") or str(DEFAULT_FRONTEND_DIST)

    @classmethod
    def validate(cls) -> None:
        """Checa a configuração antes de subir a app. Não faz nada por padrão."""


class DevelopmentConfig(Config):
    DEBUG = True
    APP_ENV = "development"
    SECRET_KEY = os.environ.get("SECRET_KEY") or DEV_FALLBACK_KEY
    CORS_ORIGINS = _env_list("CORS_ORIGINS", "http://localhost:5183,http://127.0.0.1:5183")
    # Desenvolvimento: passkeys funcionam em localhost por padrão (Vite na porta 5183).
    WEBAUTHN_RP_ID = os.environ.get("WEBAUTHN_RP_ID") or "localhost"
    WEBAUTHN_ORIGINS = _env_list("WEBAUTHN_ORIGINS", "http://localhost:5183") or ["http://localhost:5183"]

    @classmethod
    def validate(cls) -> None:
        if cls.SECRET_KEY == DEV_FALLBACK_KEY:
            warnings.warn(
                "SECRET_KEY não definida: usando chave fixa de desenvolvimento. "
                "Nunca use esta configuração em produção.",
                stacklevel=2,
            )


class ProductionConfig(Config):
    APP_ENV = "production"
    SESSION_COOKIE_SECURE = True
    SECRET_KEY = os.environ.get("SECRET_KEY", "")

    @classmethod
    def validate(cls) -> None:
        key = cls.SECRET_KEY
        if not key:
            raise RuntimeError(
                "SECRET_KEY é obrigatória em produção. Defina no .env "
                "(python -c \"import secrets; print(secrets.token_hex(32))\")."
            )
        if len(key) < MIN_SECRET_KEY_LENGTH:
            raise RuntimeError(
                f"SECRET_KEY muito curta em produção (mínimo {MIN_SECRET_KEY_LENGTH} caracteres)."
            )
        if key == DEV_FALLBACK_KEY:
            raise RuntimeError("SECRET_KEY de produção não pode ser a chave de desenvolvimento.")


class TestingConfig(Config):
    APP_ENV = "testing"
    TESTING = True
    SECRET_KEY = "test-secret-key-fixa-apenas-para-testes-0123456789"
    SQLALCHEMY_DATABASE_URI = "sqlite://"  # memória
    RATELIMIT_ENABLED = False
    RATELIMIT_STORAGE_URI = "memory://"
    WTF_CSRF_ENABLED = True  # CSRF fica ligado nos testes
    SESSION_COOKIE_SECURE = False
    CORS_ORIGINS: list[str] = []
    WEBAUTHN_RP_ID = "localhost"
    WEBAUTHN_ORIGINS = ["http://localhost"]
    TOTP_MAX_FAILURES = 5
    PUSH_NOTIFICATIONS = True
    VAPID_SUBJECT = "mailto:testes@localhost"
    PUSH_ENABLED = True
    VAPID_KEY_FILE = ":memory:"  # chave efêmera: nunca escreve arquivo durante os testes
    PUSH_ALLOWED_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com",
                          "web.push.apple.com", "notify.windows.com"]

    @classmethod
    def validate(cls) -> None:
        """Nada a validar: a chave de teste é fixa de propósito."""


CONFIG_BY_ENV = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "testing": TestingConfig,
}


def get_config_class(name: str | None = None) -> type[Config]:
    """Devolve a classe de configuração pelo nome ou pela variável APP_ENV."""
    env_name = (name or os.environ.get("APP_ENV") or "development").strip().lower()
    try:
        return CONFIG_BY_ENV[env_name]
    except KeyError as exc:
        valid = ", ".join(sorted(CONFIG_BY_ENV))
        raise RuntimeError(f"APP_ENV inválido: {env_name!r}. Use um de: {valid}.") from exc
