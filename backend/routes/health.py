"""Healthcheck: testa o banco com SELECT 1."""

import logging

from flask import Blueprint, jsonify
from sqlalchemy import text

from extensions import db

logger = logging.getLogger(__name__)

bp = Blueprint("health", __name__, url_prefix="/api/v1")


@bp.get("/health")
def health():
    try:
        db.session.execute(text("SELECT 1"))
    except Exception:
        db.session.rollback()
        logger.exception("Healthcheck: falha ao consultar o banco.")
        return jsonify(status="degraded"), 503
    return jsonify(status="ok"), 200
