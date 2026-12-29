"""Ligar os lembretes: sozinho com VAPID_SUBJECT válido; com PUSH_NOTIFICATIONS=true sem subject, sobe desligado
com aviso claro no log (não falha o boot)."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]


def _env(**extra):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("PUSH_", "VAPID_"))}
    env.update(extra)
    return env


def _push_enabled(**extra):
    codigo = "import config; print(config.DevelopmentConfig.PUSH_ENABLED)"
    saida = subprocess.run([sys.executable, "-c", codigo], cwd=BACKEND, env=_env(**extra),
                           capture_output=True, text=True, timeout=120)
    assert saida.returncode == 0, saida.stderr
    return saida.stdout.strip()


@pytest.mark.parametrize("extra, esperado", [
    ({}, "False"),  # nada definido: desligado
    ({"VAPID_SUBJECT": "mailto:operacao@exemplo.com"}, "True"),  # só o contato: liga sozinho
    ({"VAPID_SUBJECT": "https://caderno.exemplo.com"}, "True"),
    ({"VAPID_SUBJECT": "mailto:x"}, "False"),  # curto demais: inválido
    ({"VAPID_SUBJECT": "usuario@exemplo.com"}, "False"),  # sem esquema: inválido
    ({"PUSH_NOTIFICATIONS": "false", "VAPID_SUBJECT": "mailto:operacao@exemplo.com"}, "False"),  # desligado de propósito
    ({"PUSH_NOTIFICATIONS": "true"}, "False"),  # ligada sem subject: sobe desligada
    ({"PUSH_NOTIFICATIONS": "", "VAPID_SUBJECT": "mailto:operacao@exemplo.com"}, "True"),  # vazia = automático (compose)
    ({"PUSH_NOTIFICATIONS": "", "VAPID_SUBJECT": ""}, "False"),
])
def test_ligar_os_lembretes(extra, esperado):
    assert _push_enabled(**extra) == esperado


def test_ligada_sem_subject_avisa_no_log_e_sobe(tmp_path):
    codigo = "from app import create_app; a = create_app('development'); print('ok', a.config['PUSH_ENABLED'])"
    saida = subprocess.run([sys.executable, "-c", codigo], cwd=BACKEND,
                           env=_env(PUSH_NOTIFICATIONS="true", DATABASE_URL="sqlite:///" + (tmp_path / "c.db").as_posix(),
                                    SECRET_KEY="x" * 40),
                           capture_output=True, text=True, timeout=120)
    assert saida.returncode == 0, saida.stderr
    assert "ok False" in saida.stdout
    assert "Lembretes por push desligados" in saida.stderr
