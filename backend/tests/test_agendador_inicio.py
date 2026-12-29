"""Onde o agendador dos lembretes começa e onde NÃO começa.

Não começa: criar o app (import), `flask db upgrade`, comandos da CLI, pytest, pai do recarregador.
Começa: post_worker_init do gunicorn (container) e o filho do recarregador em servir_dev (start.ps1).
"""

import os
import subprocess
import sys
import threading
from pathlib import Path

import pytest

from app import create_app
from services import reminder_scheduler

BACKEND = Path(__file__).resolve().parents[1]
ENV_PUSH = {"PUSH_NOTIFICATIONS": "true", "VAPID_SUBJECT": "mailto:teste@example.com"}


def _threads_do_agendador():
    return [t for t in threading.enumerate() if t.name == "lembretes-agendador"]


def _ambiente(tmp_path, extra=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("PUSH_", "VAPID_", "FLASK_", "WERKZEUG_"))}
    env.update({
        "APP_ENV": "development",
        "SECRET_KEY": "x" * 40,
        "DATABASE_URL": "sqlite:///" + (tmp_path / "inicio.db").as_posix(),
        "VAPID_KEY_FILE": (tmp_path / "vapid.pem").as_posix(),
        **ENV_PUSH,
    })
    env.update(extra or {})
    return env


def _ligar_push(monkeypatch):
    """A configuração é lida na importação: liga na classe de desenvolvimento, como o ambiente faria."""
    from config import DevelopmentConfig

    monkeypatch.setattr(DevelopmentConfig, "PUSH_NOTIFICATIONS", True)
    monkeypatch.setattr(DevelopmentConfig, "PUSH_ENABLED", True)


def test_criar_o_app_nao_inicia_o_agendador(monkeypatch):
    _ligar_push(monkeypatch)
    antes = len(_threads_do_agendador())
    app = create_app("development")
    assert app.config["PUSH_ENABLED"] is True
    assert len(_threads_do_agendador()) == antes


@pytest.mark.parametrize("comando", [
    ["db", "upgrade"],
    ["user", "count"],
])
def test_cli_e_flask_db_upgrade_nao_iniciam_o_agendador(tmp_path, comando):
    ambiente = _ambiente(tmp_path)
    for passo in (["db", "upgrade"], comando):  # o user count precisa das tabelas
        resultado = subprocess.run(
            [sys.executable, "-m", "flask", "--app", "app", *passo],
            cwd=BACKEND, env=ambiente, capture_output=True, text=True, timeout=180,
        )
        assert resultado.returncode == 0, resultado.stderr
        assert "agendador de lembretes iniciado" not in resultado.stdout + resultado.stderr


def test_pytest_nao_inicia_o_agendador(app):
    assert app.config["TESTING"] is True
    assert _threads_do_agendador() == []


def test_pai_do_recarregador_nao_inicia_e_o_filho_inicia():
    from servir_dev import deve_iniciar_agendador

    assert deve_iniciar_agendador({}, usa_recarregador=True) is False  # pai: só observa arquivos
    assert deve_iniciar_agendador({"WERKZEUG_RUN_MAIN": "true"}, usa_recarregador=True) is True  # filho: atende
    assert deve_iniciar_agendador({}, usa_recarregador=False) is True  # sem recarregador: único processo


def test_gunicorn_inicia_o_agendador_no_worker(monkeypatch):
    import gunicorn_conf

    chamadas = []
    monkeypatch.setattr(reminder_scheduler, "start_scheduler", lambda app: chamadas.append(app))
    gunicorn_conf.post_worker_init(None)
    assert len(chamadas) == 1


def test_start_scheduler_so_liga_com_a_funcao_ativa(monkeypatch):
    monkeypatch.setattr(reminder_scheduler.ReminderScheduler, "start", lambda self: None)
    _ligar_push(monkeypatch)
    ligado = create_app("development")
    scheduler = reminder_scheduler.start_scheduler(ligado)
    assert scheduler is not None
    testes = create_app("testing")
    assert reminder_scheduler.start_scheduler(testes) is None


def test_start_ps1_sobe_pelo_servir_dev_com_lembretes_no_localhost():
    texto = (BACKEND.parent / "start.ps1").read_text(encoding="utf-8-sig")
    janela_api = texto[texto.index("$apiScript"):texto.index("$webScript")]
    assert "servir_dev.py" in janela_api
    assert "flask run" not in janela_api
    assert "PUSH_NOTIFICATIONS" in janela_api and "VAPID_SUBJECT" in janela_api


def test_iniciar_o_agendador_cria_a_chave_vapid_no_boot(monkeypatch, tmp_path):
    """No boot do servidor a chave VAPID já existe no arquivo (em /data/banco no container), não só na primeira
    requisição de configuração."""
    monkeypatch.setattr(reminder_scheduler.ReminderScheduler, "start", lambda self: None)
    _ligar_push(monkeypatch)
    arquivo = tmp_path / "vapid_private.pem"
    app = create_app("development")
    app.config["VAPID_KEY_FILE"] = str(arquivo)
    assert not arquivo.exists()
    reminder_scheduler.start_scheduler(app)
    assert arquivo.exists()
    conteudo = arquivo.read_bytes()
    reminder_scheduler.start_scheduler(app)  # segunda vez: mesma chave, não gera outra
    assert arquivo.read_bytes() == conteudo
