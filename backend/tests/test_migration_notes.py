"""Migração dos post-its: day_notes copiados (com divisão de textos longos) e downgrade funcional."""

import pytest
from flask_migrate import downgrade, upgrade
from sqlalchemy import inspect, text

from app import create_app
from config import BASE_DIR, TestingConfig
from extensions import db

PREVIOUS = "384b530aa706"
HEAD = "5de6773de6d7"
MIGRATIONS = str(BASE_DIR / "migrations")


@pytest.fixture
def file_app(tmp_path, monkeypatch):
    """App com banco de arquivo temporário (a migração precisa de um banco de verdade)."""
    url = "sqlite:///" + (tmp_path / "mig.db").as_posix()
    monkeypatch.setattr(TestingConfig, "SQLALCHEMY_DATABASE_URI", url)
    application = create_app("testing")
    yield application
    with application.app_context():
        db.session.remove()
        db.engine.dispose()


def _columns(table):
    return {c["name"] for c in inspect(db.engine).get_columns(table)}


def test_upgrade_copies_day_notes_splitting_long_texts_then_downgrade_restores(file_app):
    long_text = "A" * 1000 + "B" * 1000 + "C" * 500  # 2500 caracteres: três post-its
    with file_app.app_context():
        upgrade(directory=MIGRATIONS, revision=PREVIOUS)
        db.session.execute(text(
            "INSERT INTO users (id, email, password_hash, first_name, last_name, is_admin, "
            "session_version, week_start, created_at) VALUES "
            "(1, 'ana@exemplo.com', 'x', 'Ana', '', 0, 1, 0, '2026-01-01 00:00:00')"
        ))
        db.session.execute(text(
            "INSERT INTO day_notes (user_id, date, text) VALUES (1, '2026-03-05', :longo), (1, '2026-03-06', 'curta')"
        ), {"longo": long_text})
        db.session.commit()

        upgrade(directory=MIGRATIONS, revision=HEAD)

        assert "day_notes" not in inspect(db.engine).get_table_names()
        assert {"city_name", "city_lat", "city_timezone"} <= _columns("users")
        rows = db.session.execute(text(
            "SELECT date, position, scope, text FROM notes WHERE user_id = 1 ORDER BY date, position"
        )).fetchall()
        march5 = [r for r in rows if r.date == "2026-03-05"]
        assert [len(r.text) for r in march5] == [1000, 1000, 500]
        assert "".join(r.text for r in march5) == long_text
        assert [r.position for r in march5] == [0, 1, 2]
        assert all(r.scope == "day" for r in rows)
        assert [r.text for r in rows if r.date == "2026-03-06"] == ["curta"]

        db.session.remove()  # fecha a leitura aberta: no WAL ela não enxerga a escrita da migração
        downgrade(directory=MIGRATIONS, revision=PREVIOUS)
        db.session.remove()

        assert "notes" not in inspect(db.engine).get_table_names()
        assert not ({"city_name", "city_lat", "city_timezone"} & _columns("users"))
        restored = db.session.execute(text(
            "SELECT date, text FROM day_notes WHERE user_id = 1 ORDER BY date"
        )).fetchall()
        assert [tuple(r) for r in restored] == [("2026-03-05", long_text), ("2026-03-06", "curta")]
        db.session.remove()
