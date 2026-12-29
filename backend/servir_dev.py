"""Servidor da API em desenvolvimento (start.ps1). Equivale a `flask run --reload`, com o agendador dos lembretes.

O agendador sobe só no processo que atende: com recarregador, o filho (WERKZEUG_RUN_MAIN=true); sem ele, o
único processo. O pai do recarregador só observa arquivos e não entrega nada.

Uso: python servir_dev.py --host 127.0.0.1 --port 5000 [--sem-recarregador]
"""

import argparse
import os
from collections.abc import Mapping


def deve_iniciar_agendador(ambiente: Mapping, usa_recarregador: bool) -> bool:
    """True só no processo que vai atender requisições."""
    if not usa_recarregador:
        return True
    return ambiente.get("WERKZEUG_RUN_MAIN") == "true"


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description="API do Caderno de Bolso em desenvolvimento")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=5000)
    parser.add_argument("--sem-recarregador", action="store_true")
    args = parser.parse_args(argv)

    from werkzeug.serving import run_simple

    from app import app
    from services.reminder_scheduler import start_scheduler

    usa_recarregador = not args.sem_recarregador
    if deve_iniciar_agendador(os.environ, usa_recarregador):
        start_scheduler(app)
    run_simple(args.host, args.port, app, use_reloader=usa_recarregador, use_debugger=False, threaded=True)


if __name__ == "__main__":
    main()
