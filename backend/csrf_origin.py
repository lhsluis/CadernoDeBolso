"""Checagem de origem para escritas em HTTPS, no lugar do Referer exigido pelo Flask-WTF.

O site envia Referrer-Policy: no-referrer, então o navegador não manda Referer. O cabeçalho Origin
continua sendo enviado nos POST/PUT/PATCH/DELETE. Modelo igual ao CsrfViewMiddleware do Django:
Origin precisa ser a mesma origem do site; sem Origin, o Referer precisa ser da mesma origem.
"""

from urllib.parse import urlsplit

from flask import Flask, current_app, request
from flask_wtf.csrf import CSRFError


def _origin_key(url: str) -> tuple[str, str, int] | None:
    """(esquema, host, porta) em minúsculas, com a porta padrão do esquema preenchida. None se malformado."""
    try:
        parts = urlsplit(url)
        host, port = parts.hostname, parts.port
    except ValueError:
        return None
    scheme = parts.scheme.lower()
    if not scheme or not host:
        return None
    if port is None:
        port = 443 if scheme == "https" else 80
    return scheme, host.lower(), port


def _same_origin(url: str) -> bool:
    candidate = _origin_key(url)
    expected = _origin_key(f"https://{request.host}")
    return candidate is not None and expected is not None and candidate == expected


def check_same_origin() -> None:
    """Em HTTPS, escritas precisam vir do próprio site (Origin, ou Referer quando não há Origin)."""
    if not current_app.config.get("WTF_CSRF_ENABLED") or not request.is_secure:
        return
    if request.method not in current_app.config["WTF_CSRF_METHODS"]:
        return

    origin = request.headers.get("Origin")
    if origin is not None:
        if origin == "null" or not _same_origin(origin):
            raise CSRFError("Origem da requisição não confere.")
        return

    referer = request.headers.get("Referer")
    if not referer or not _same_origin(referer):
        raise CSRFError("Referer ausente ou de outra origem.")


def register_origin_check(app: Flask) -> None:
    app.before_request(check_same_origin)
