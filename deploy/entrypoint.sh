#!/bin/sh
# Entrada do container: cópia de segurança do banco, depois migração, depois o servidor.
# Qualquer falha aqui para o container (set -e): se a migração falhar, a app não sobe.
set -eu

case "${DATABASE_URL:-}" in
    sqlite:///*) ;;
    *)
        echo "DATABASE_URL precisa ser um SQLite (sqlite:////data/banco/app.db). Valor atual: ${DATABASE_URL:-vazio}" >&2
        exit 1
        ;;
esac

DB_FILE="${DATABASE_URL#sqlite:///}"
DB_DIR="$(dirname "$DB_FILE")"
BACKUP_DIR="${BACKUP_DIR:-/data/backups}"

if [ ! -w "$DB_DIR" ]; then
    echo "Sem permissão de escrita em $DB_DIR. Confira PUID e PGID no .env (guia: docs/deploy-synology.md)." >&2
    exit 1
fi

# 1) Cópia de segurança antes de qualquer mudança no esquema. Banco novo (primeira subida) não tem o que copiar.
if [ -f "$DB_FILE" ]; then
    echo "Cópia de segurança antes de subir..."
    if ! python /app/backend/backup_db.py "$DB_FILE" "$BACKUP_DIR/antes-de-subir" --keep 5; then
        echo "A cópia de segurança falhou (o banco pode estar danificado). A app NÃO vai subir e o container vai reiniciar em loop até corrigir." >&2
        echo "Para restaurar um backup íntegro, na pasta do projeto no NAS: sh deploy/restaurar-backup.sh diarios/<arquivo>.db (guia: docs/deploy-synology.md, seção 6)." >&2
        exit 1
    fi
else
    echo "Banco novo: nada para copiar."
fi

# 2) Migração do esquema. Falhou, para aqui.
cd /app/backend
if ! flask db upgrade; then
    echo "A migração falhou ou a configuração é inválida (veja o erro acima). A app NÃO vai subir. A cópia de antes está em $BACKUP_DIR/antes-de-subir." >&2
    exit 1
fi

# 3) Servidor (CMD do Dockerfile: gunicorn).
exec "$@"
