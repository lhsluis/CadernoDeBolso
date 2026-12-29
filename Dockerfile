# Imagem única do Caderno de Bolso (API Flask + site React), para rodar no Synology.
# Etapa 1 compila o frontend com Node; etapa 2 instala as dependências Python num venv;
# a imagem final leva só o venv, o código do backend e o build do site. Sem Node, sem compilador.
# Imagens-base fixadas por versão e digest. Para atualizar, troque as duas linhas juntas.

# ---------- Etapa 1: build do frontend ----------
FROM node:22.24.0-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS frontend-build
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---------- Etapa 2: dependências Python ----------
FROM python:3.12.16-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 AS python-build
ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"
COPY backend/requirements.txt /tmp/requirements.txt
# Só o requirements.txt (sem pytest/ruff). pip sai do venv: não é usado em produção.
RUN pip install -r /tmp/requirements.txt \
    && pip uninstall -y pip \
    && rm -f /tmp/requirements.txt

# ---------- Etapa 3: imagem final ----------
FROM python:3.12.16-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:${PATH}" \
    APP_ENV=production \
    FLASK_APP=app.py \
    DATABASE_URL=sqlite:////data/banco/app.db \
    BACKUP_DIR=/data/backups

# Usuário sem privilégios. O compose troca pelo PUID/PGID do Synology (ver docker-compose.yml).
RUN groupadd --system --gid 10001 caderno \
    && useradd --system --uid 10001 --gid caderno --no-create-home --shell /usr/sbin/nologin caderno \
    && mkdir -p /data/banco /data/backups /app/backend/instance

COPY --from=python-build /opt/venv /opt/venv
COPY backend/ /app/backend/
COPY --from=frontend-build /src/frontend/dist /app/frontend/dist
COPY deploy/entrypoint.sh /app/deploy/entrypoint.sh
RUN sed -i 's/\r$//' /app/deploy/entrypoint.sh \
    && chmod 0755 /app/deploy/entrypoint.sh \
    && find /app -name __pycache__ -prune -exec rm -rf {} + \
    && chmod -R a+rX /app /opt/venv

WORKDIR /app/backend
USER 10001:10001
EXPOSE 8000

# Healthcheck pela própria API (SELECT 1 no banco). Só stdlib do Python: a imagem não traz curl nem wget.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["python", "-c", "import sys, urllib.request as u; sys.exit(0 if u.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=4).status == 200 else 1)"]

ENTRYPOINT ["/app/deploy/entrypoint.sh"]
# 1 processo + 4 threads. Motivo: SQLite aceita um escritor por vez (WAL + busy_timeout já cuidam da fila),
# e o limite de requisição (Flask-Limiter) e o cache da previsão ficam na memória de CADA processo.
# Com 2+ processos, cada um teria seus próprios contadores e os limites deixariam de valer.
CMD ["gunicorn", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "1", \
     "--worker-class", "gthread", \
     "--threads", "4", \
     "--timeout", "60", \
     "--graceful-timeout", "20", \
     "--access-logfile", "-", \
     "--config", "gunicorn_conf.py", \
     "app:app"]
