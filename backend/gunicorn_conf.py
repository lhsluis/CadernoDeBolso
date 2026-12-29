"""Configuração do gunicorn do container (CMD do Dockerfile: --config gunicorn_conf.py).

O agendador dos lembretes começa aqui, no worker que atende (post_worker_init). Não começa ao importar o app,
então `flask db upgrade`, os comandos da CLI e o pytest não o iniciam.
"""


def post_worker_init(worker):  # noqa: ARG001 - assinatura do gunicorn
    from app import app
    from services.reminder_scheduler import start_scheduler

    start_scheduler(app)
