#!/bin/sh
# Backup diário do Caderno de Bolso. Rode pelo Agendador de Tarefas do DSM (usuário root), uma vez por dia.
# Roda dentro do container em execução (API de backup do SQLite, segura com WAL) e confere a integridade de cada cópia.
# Retenção: 7 diárias (/data/backups/diarios) e 4 semanais (/data/backups/semanais).
set -eu

export PATH="/usr/local/bin:/usr/bin:/bin:${PATH:-}"
CONTAINER="${CONTAINER:-caderno-de-bolso}"

if ! docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') Container $CONTAINER não está rodando. Backup NÃO feito." >&2
    exit 1
fi

docker exec "$CONTAINER" python /app/backend/backup_db.py \
    /data/banco/app.db /data/backups/diarios --keep 7 \
    --semanal /data/backups/semanais --keep-semanal 4
