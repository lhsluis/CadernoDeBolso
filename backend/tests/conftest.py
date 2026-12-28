"""Fixtures compartilhadas: app de teste, cliente com CSRF e usuários logados por convite."""

import pytest
from sqlalchemy import select

from app import create_app
from extensions import db
from models import User
from services import invite_service

PASSWORD = "Senha-Forte-123"


class ApiClient:
    """Cliente de teste que busca um CSRF antes de cada escrita, como o front faz."""

    def __init__(self, app):
        self.client = app.test_client()

    def csrf(self) -> str:
        return self.client.get("/api/v1/auth/csrf").get_json()["csrf_token"]

    def get(self, url: str, **kwargs):
        return self.client.get(url, **kwargs)

    def post(self, url: str, json=None, *, csrf: bool = True):
        headers = {"X-CSRFToken": self.csrf()} if csrf else {}
        return self.client.post(url, json=json, headers=headers)

    def patch(self, url: str, json=None):
        return self.client.patch(url, json=json, headers={"X-CSRFToken": self.csrf()})

    def put(self, url: str, json=None):
        return self.client.put(url, json=json, headers={"X-CSRFToken": self.csrf()})

    def delete(self, url: str):
        return self.client.delete(url, headers={"X-CSRFToken": self.csrf()})


@pytest.fixture
def app():
    """App de teste com SQLite em memória. Sem app_context aberto durante o teste."""
    application = create_app("testing")
    with application.app_context():
        db.create_all()
    yield application
    with application.app_context():
        db.session.remove()
        db.drop_all()


@pytest.fixture
def api(app) -> ApiClient:
    """Cliente anônimo."""
    return ApiClient(app)


@pytest.fixture
def new_client(app):
    """Fábrica de clientes independentes (cada um com seus cookies de sessão)."""
    return lambda: ApiClient(app)


@pytest.fixture
def make_invite(app):
    """Gera convites pela camada de serviço. Devolve a lista de códigos."""

    def _make(count: int = 1, minutes: int = 30, created_by: int | None = None) -> list[str]:
        with app.app_context():
            invites = invite_service.create_invites(created_by, count, minutes)
            return [invite.code for invite in invites]

    return _make


@pytest.fixture
def make_user(app, make_invite):
    """Cria usuário por convite e devolve um ApiClient já logado."""

    def _make(email: str, admin: bool = False, password: str = PASSWORD) -> ApiClient:
        code = make_invite()[0]
        client = ApiClient(app)
        resp = client.post(
            "/api/v1/auth/register",
            json={"first_name": "Ana", "email": email, "password": password, "invite_code": code},
        )
        assert resp.status_code == 201, resp.get_json()
        if admin:
            with app.app_context():
                user = db.session.scalar(select(User).where(User.email == email))
                user.is_admin = True
                db.session.commit()
        return client

    return _make


@pytest.fixture
def user_id_of(app):
    """Devolve o id de um usuário pelo e-mail."""

    def _find(email: str) -> int:
        with app.app_context():
            return db.session.scalar(select(User.id).where(User.email == email))

    return _find
