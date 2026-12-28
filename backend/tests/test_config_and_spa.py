"""Configuração de produção, cabeçalhos e a SPA servida pela API."""

import pytest

from app import create_app
from config import ProductionConfig


def test_production_without_secret_key_fails(monkeypatch):
    monkeypatch.setattr(ProductionConfig, "SECRET_KEY", "")

    with pytest.raises(RuntimeError, match="SECRET_KEY é obrigatória"):
        create_app("production")


def test_production_short_secret_key_fails(monkeypatch):
    monkeypatch.setattr(ProductionConfig, "SECRET_KEY", "curta")

    with pytest.raises(RuntimeError, match="muito curta"):
        create_app("production")


@pytest.fixture
def spa_dist(tmp_path, monkeypatch):
    """Build falso do front, em pasta temporária, apontado por FRONTEND_DIST."""
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><html><body>APP-SHELL</body></html>", encoding="utf-8")
    (dist / "assets" / "app-abc123.js").write_text("console.log('ok');", encoding="utf-8")
    (dist / "sw.js").write_text("self.addEventListener('fetch', () => {});", encoding="utf-8")
    monkeypatch.setenv("FRONTEND_DIST", str(dist))
    return dist


@pytest.fixture
def spa_client(spa_dist):
    application = create_app("testing")
    return application.test_client()


def test_spa_serves_index_for_screen_routes(spa_client):
    resp = spa_client.get("/")
    assert resp.status_code == 200
    assert b"APP-SHELL" in resp.data

    deep = spa_client.get("/ano/2026/semana")
    assert deep.status_code == 200
    assert b"APP-SHELL" in deep.data


def test_unknown_api_route_is_json_404_not_index(spa_client):
    resp = spa_client.get("/api/xyz")

    assert resp.status_code == 404
    assert resp.is_json
    assert resp.get_json()["error"]["code"] == "NOT_FOUND"
    assert b"APP-SHELL" not in resp.data


def test_security_headers_on_index(spa_client):
    resp = spa_client.get("/")

    assert "default-src 'self'" in resp.headers["Content-Security-Policy"]
    assert "frame-ancestors 'none'" in resp.headers["Content-Security-Policy"]
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    assert resp.headers["Referrer-Policy"] == "no-referrer"
    assert resp.headers["Cache-Control"] == "no-cache"
    assert "Strict-Transport-Security" not in resp.headers  # só em https


def test_security_headers_and_cache_on_asset(spa_client):
    resp = spa_client.get("/assets/app-abc123.js")

    assert resp.status_code == 200
    assert "script-src 'self'" in resp.headers["Content-Security-Policy"]
    assert resp.headers["X-Frame-Options"] == "DENY"
    assert resp.headers["Cache-Control"] == "public, max-age=31536000, immutable"


def test_sw_is_not_cached(spa_client):
    resp = spa_client.get("/sw.js")

    assert resp.status_code == 200
    assert resp.headers["Cache-Control"] == "no-cache"


def test_api_responses_are_no_store_and_hsts_only_over_https(spa_client):
    resp = spa_client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.headers["Cache-Control"] == "no-store"
    assert "Content-Security-Policy" in resp.headers

    secure = spa_client.get("/", base_url="https://localhost")
    assert secure.headers["Strict-Transport-Security"].startswith("max-age=31536000")


def test_without_dist_the_api_still_works(monkeypatch, tmp_path):
    monkeypatch.setenv("FRONTEND_DIST", str(tmp_path / "nao-existe"))
    client = create_app("testing").test_client()

    assert client.get("/api/v1/health").status_code == 200
    assert client.get("/qualquer").status_code == 404


def test_hsts_with_trusted_proxy_and_forwarded_https(monkeypatch, spa_dist):
    """ProxyFix é a camada mais externa: X-Forwarded-Proto vale para o cabeçalho HSTS."""
    from config import TestingConfig

    monkeypatch.setattr(TestingConfig, "TRUST_PROXY", True)
    client = create_app("testing").test_client()

    resp = client.get("/api/v1/health", headers={"X-Forwarded-Proto": "https"})

    assert resp.headers["Strict-Transport-Security"].startswith("max-age=31536000")


def test_missing_asset_is_not_cached_as_immutable(spa_client):
    resp = spa_client.get("/assets/nao-existe-123.js")

    assert resp.status_code == 404
    assert resp.headers["Cache-Control"] == "no-store"


def test_tipos_de_midia_do_front(spa_dist, monkeypatch):
    """.webmanifest tem o tipo certo e no-cache; js, css, woff2 e png seguem como antes."""
    (spa_dist / "manifest.webmanifest").write_text('{"name": "Caderno de Bolso"}', encoding="utf-8")
    (spa_dist / "assets" / "app.css").write_text("body{}", encoding="utf-8")
    (spa_dist / "assets" / "fonte.woff2").write_bytes(b"wOF2")
    (spa_dist / "icone.png").write_bytes(b"\x89PNG\r\n\x1a\n")
    client = create_app("testing").test_client()

    manifest = client.get("/manifest.webmanifest")
    assert manifest.status_code == 200
    assert manifest.headers["Content-Type"] == "application/manifest+json"
    assert manifest.headers["Cache-Control"] == "no-cache"

    assert client.get("/assets/app-abc123.js").headers["Content-Type"].startswith("text/javascript")
    assert client.get("/assets/app.css").headers["Content-Type"].startswith("text/css")
    assert client.get("/assets/fonte.woff2").headers["Content-Type"] == "font/woff2"
    assert client.get("/icone.png").headers["Content-Type"] == "image/png"
