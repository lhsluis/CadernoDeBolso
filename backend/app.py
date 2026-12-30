"""Fábrica da aplicação Flask: liga extensões, blueprints, erros, CLI e (se existir) o front.

Uso local:  flask run   (dentro de backend/, com a .venv ativa)
Produção:   gunicorn app:app
"""

import logging
import os
from pathlib import Path

from flask import Flask, abort, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix
from whitenoise import WhiteNoise

from cli import register_cli
from config import BASE_DIR, get_config_class
from errors import UNAUTHENTICATED, ApiError, register_error_handlers
from extensions import cors, csrf, db, limiter, login_manager, migrate
from csrf_origin import register_origin_check
from routes.activities import bp as activities_bp
from routes.auth import bp as auth_bp
from routes.categories import bp as categories_bp
from routes.colors import bp as colors_bp
from routes.health import bp as health_bp
from routes.invites import bp as invites_bp
from routes.diary import bp as diary_bp
from routes.diary import diary_body_limit
from routes.notes import bp as notes_bp
from routes.notificacoes import bp as notificacoes_bp
from routes.page_stickers import bp as page_stickers_bp
from routes.push import bp as push_bp
from routes.users import bp as users_bp
from routes.weather import bp as weather_bp
from services.auth_service import enforce_password_change, load_user

SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; "
        "manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; "
        "frame-ancestors 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
}
HSTS = "max-age=31536000; includeSubDomains"
# Arquivos do front que mudam a cada deploy: sempre revalidados.
NO_CACHE_PATHS = {"/", "/index.html", "/sw.js", "/manifest.webmanifest"}
IMMUTABLE_PREFIX = "/assets/"
IMMUTABLE_CACHE = "public, max-age=31536000, immutable"
IMMUTABLE_STATUSES = {200, 206, 304}
MANAGED_HEADERS = {name.lower() for name in (*SECURITY_HEADERS, "Strict-Transport-Security", "Cache-Control")}


class SecurityHeadersMiddleware:
    """Cabeçalhos de segurança e de cache em TODA resposta, inclusive as do WhiteNoise.

    Fica por fora de tudo (API, WhiteNoise e Flask), então nenhuma resposta escapa.
    """

    def __init__(self, wsgi_app):
        self.wsgi_app = wsgi_app

    def __call__(self, environ, start_response):
        path = environ.get("PATH_INFO", "") or "/"
        https = environ.get("wsgi.url_scheme") == "https"

        def _start(status, headers, exc_info=None):
            content_type = ""
            kept = []
            for name, value in headers:
                if name.lower() in MANAGED_HEADERS:
                    continue
                if name.lower() == "content-type":
                    content_type = value
                kept.append((name, value))
            kept.extend(SECURITY_HEADERS.items())
            if https:
                kept.append(("Strict-Transport-Security", HSTS))
            if path.startswith("/api/"):
                kept.append(("Cache-Control", "no-store"))
            elif path.startswith(IMMUTABLE_PREFIX):
                # Só respostas de sucesso são imutáveis; erro em asset não fica em cache.
                status_code = int(status.split(" ", 1)[0])
                cache = IMMUTABLE_CACHE if status_code in IMMUTABLE_STATUSES else "no-store"
                kept.append(("Cache-Control", cache))
            elif path in NO_CACHE_PATHS or content_type.startswith("text/html"):
                kept.append(("Cache-Control", "no-cache"))
            return start_response(status, kept, exc_info)

        return self.wsgi_app(environ, _start)


def _unauthorized():
    """Resposta JSON 401 quando um endpoint protegido recebe visitante."""
    raise ApiError(UNAUTHENTICATED)


def _frontend_dist(app: Flask) -> Path | None:
    """Pasta do build da SPA, se existir. FRONTEND_DIST (env, lida na hora) ou o padrão; relativo ao backend."""
    raw = os.environ.get("FRONTEND_DIST") or app.config["FRONTEND_DIST"]
    path = Path(raw)
    if not path.is_absolute():
        path = BASE_DIR / path
    return path.resolve() if path.is_dir() else None


def _mount_frontend(app: Flask, dist: Path) -> None:
    """Serve os arquivos do build por WhiteNoise e devolve index.html para rotas de tela."""
    # .webmanifest não está no mapa padrão do WhiteNoise (sairia como octet-stream e o navegador não instala o app).
    app.wsgi_app = WhiteNoise(
        app.wsgi_app,
        root=str(dist),
        autorefresh=False,
        mimetypes={".webmanifest": "application/manifest+json"},
    )

    @app.get("/")
    @app.get("/<path:path>")
    def spa(path: str = ""):
        # /api/ inexistente é 404 JSON, nunca a página. /assets/ inexistente também.
        if path == "api" or path.startswith("api/") or path.startswith("assets/"):
            abort(404)
        return send_from_directory(dist, "index.html")


def create_app(config_name: str | None = None) -> Flask:
    config_class = get_config_class(config_name)
    config_class.validate()

    logging.basicConfig(level=logging.INFO)

    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_class)
    app.json.sort_keys = False
    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)
    migrate.init_app(app, db, render_as_batch=True)
    # Antes do CSRF: ele lê o formulário e já consumiria o corpo com o limite padrão.
    app.before_request(diary_body_limit)
    csrf.init_app(app)
    register_origin_check(app)
    limiter.init_app(app)

    login_manager.session_protection = None  # não prende a sessão ao IP
    login_manager.login_view = None
    login_manager.init_app(app)
    login_manager.user_loader(load_user)
    login_manager.unauthorized_handler(_unauthorized)

    if app.config["PUSH_NOTIFICATIONS"] and not app.config["PUSH_ENABLED"]:
        logging.getLogger("caderno.lembretes").warning(
            "Lembretes por push desligados: PUSH_NOTIFICATIONS está ligada, mas VAPID_SUBJECT está vazio ou "
            "inválido. Use mailto:<contato> ou https://<site> e reinicie."
        )

    if app.config["APP_ENV"] == "development" and app.config["CORS_ORIGINS"]:
        cors.init_app(
            app,
            resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
            supports_credentials=True,
        )

    register_error_handlers(app)
    # Troca de senha obrigatória: a API recusa o resto até a troca (a trava é no servidor).
    app.before_request(enforce_password_change)
    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(invites_bp)
    app.register_blueprint(users_bp)
    app.register_blueprint(categories_bp)
    app.register_blueprint(activities_bp)
    app.register_blueprint(colors_bp)
    app.register_blueprint(notes_bp)
    app.register_blueprint(diary_bp)
    app.register_blueprint(page_stickers_bp)
    app.register_blueprint(weather_bp)
    app.register_blueprint(push_bp)
    app.register_blueprint(notificacoes_bp)
    register_cli(app)

    dist = _frontend_dist(app)
    if dist is not None:
        _mount_frontend(app, dist)


    app.wsgi_app = SecurityHeadersMiddleware(app.wsgi_app)
    if app.config["TRUST_PROXY"]:
        # ProxyFix por último = camada mais externa: ajusta wsgi.url_scheme antes de tudo ler o ambiente.
        hops = app.config["TRUST_PROXY_HOPS"]
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=hops, x_proto=hops, x_host=hops)
    return app


# Objeto WSGI para o Gunicorn (`gunicorn app:app`) e para o `flask` CLI.
app = create_app()
