#!/bin/sh
# Restaura o banco a partir de um backup. Uso (na pasta do projeto no NAS, como admin ou root):
#   sh deploy/restaurar-backup.sh diarios/app-AAAAMMDD-HHMMSS-ffffff.db
# O caminho é relativo à pasta de backups (ex.: diarios/..., semanais/..., antes-de-subir/...).
# Para o app, confere o backup, guarda o banco atual em antes-da-restauracao/ e troca. Se o backup estiver ruim, nada muda.
set -eu

export PATH="/usr/local/bin:/usr/bin:/bin:${PATH:-}"
PROJETO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJETO"

if [ "$#" -ne 1 ]; then
    echo "Uso: sh deploy/restaurar-backup.sh <caminho relativo a dados/backups, ex.: diarios/app-....db>" >&2
    exit 2
fi
ARQUIVO="$1"
case "$ARQUIVO" in
    /*|*..*) echo "Informe um caminho relativo à pasta de backups, sem .. nem barra inicial." >&2; exit 2 ;;
esac

echo "Você vai substituir o banco atual pelo backup: $ARQUIVO"
echo "O banco atual será guardado em antes-da-restauracao/ (dentro da pasta de backups)."
printf "Digite RESTAURAR para continuar: "
read -r RESPOSTA
if [ "$RESPOSTA" != "RESTAURAR" ]; then
    echo "Cancelado. Nada foi alterado."
    exit 1
fi

docker compose stop app

# Roda uma vez, com o mesmo usuário, os mesmos volumes e o mesmo .env do app.
set +e
docker compose run --rm --no-deps --entrypoint python app \
    /app/backend/restore_db.py \
    "/data/backups/$ARQUIVO" /data/banco/app.db /data/backups/antes-da-restauracao
STATUS=$?
set -e

if [ "$STATUS" -ne 0 ]; then
    echo "A restauração NÃO foi feita (veja a mensagem acima). Subindo o app com o banco que já estava." >&2
    docker compose up -d app
    exit 1
fi

docker compose up -d app
echo "Restauração concluída. Confira o site e a API: /api/v1/health deve responder status ok."
