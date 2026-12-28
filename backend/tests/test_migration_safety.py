"""Segurança das migrações (SQLite, banco em arquivo): nada se perde entre revisões e falhas não deixam o banco pela metade."""

import shutil
from pathlib import Path

import pytest
from flask_migrate import downgrade, upgrade
from sqlalchemy import inspect, text

from app import create_app
from config import BASE_DIR, TestingConfig
from extensions import db

R_INICIAL = "760d36f206ae"
R_ATIVIDADES = "384b530aa706"
R_NOTAS = "5de6773de6d7"
R_2FA = "bb1ac65d495b"  # 2FA e passkeys
R_HEAD = "f3a1c9e2b7d4"  # adesivos de emoji (colunas novas; head atual)
MIGRATIONS = str(BASE_DIR / "migrations")
TABLES = ["users", "invite_codes", "categories", "activities", "activity_exceptions", "user_colors", "notes"]


@pytest.fixture
def file_app(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "seg.db").as_posix()
    monkeypatch.setattr(TestingConfig, "SQLALCHEMY_DATABASE_URI", url)
    application = create_app("testing")
    yield application
    with application.app_context():
        db.session.remove()
        db.engine.dispose()


def _run(sql, **params):
    db.session.execute(text(sql), params)
    db.session.commit()


def _count(table):
    return db.session.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar()


def _present(table):
    return table in inspect(db.engine).get_table_names()


def _seed_users():
    _run("INSERT INTO users (id,email,password_hash,first_name,last_name,is_admin,session_version,week_start,created_at) "
         "VALUES (1,'ana@exemplo.com','x','Ana','',1,1,0,'2026-01-01 00:00:00'),"
         "(2,'bia@exemplo.com','x','Bia','',0,1,1,'2026-01-01 00:00:00')")
    _run("INSERT INTO invite_codes (id,code,created_at,expires_at,created_by_user_id) "
         "VALUES (1,'AAAA-BBBB-CCCC','2026-01-01 00:00:00','2026-12-31 00:00:00',1)")


def _seed_activities():
    _run("INSERT INTO categories (id,user_id,name,name_key,color,position,created_at,updated_at) "
         "VALUES (1,1,'Saúde','saude','#f4c2c2',0,'2026-01-01 00:00:00','2026-01-01 00:00:00')")
    _run("INSERT INTO activities (id,user_id,title,note,search_key,date,category_id,position,freq,\"interval\",weekdays,"
         "created_at,updated_at) VALUES (1,1,'Dentista','','dentista','2026-01-05',1,0,'monthly',1,'',"
         "'2026-01-01 00:00:00','2026-01-01 00:00:00')")
    _run("INSERT INTO activity_exceptions (id,activity_id,occurrence_date,cancelled,title) "
         "VALUES (1,1,'2026-02-05',0,'Dentista movido')")
    _run("INSERT INTO user_colors (id,user_id,color) VALUES (1,1,'#b5d8eb')")


def _counts_expected(stage):
    base = {"users": 2, "invite_codes": 1}
    if stage == "inicial":
        return base
    base.update({"categories": 1, "activities": 1, "activity_exceptions": 1, "user_colors": 1})
    return base


def test_every_pair_of_revisions_keeps_users_activities_exceptions_categories_colors_invites_and_notes(file_app):
    with file_app.app_context():
        upgrade(directory=MIGRATIONS, revision=R_INICIAL)
        _seed_users()
        assert _count("users") == 2

        upgrade(directory=MIGRATIONS, revision=R_ATIVIDADES)
        _seed_activities()
        db.session.execute(text("INSERT INTO day_notes (user_id,date,text) VALUES (1,'2026-03-05',:t)"),
                           {"t": "A" * 1000 + "B" * 500})
        db.session.commit()
        for table, expected in _counts_expected("atividades").items():
            assert _count(table) == expected, table

        upgrade(directory=MIGRATIONS, revision=R_NOTAS)
        assert _count("notes") == 2  # 1500 caracteres viram dois post-its
        assert not _present("day_notes")
        upgrade(directory=MIGRATIONS, revision=R_HEAD)
        for table, expected in _counts_expected("atividades").items():
            assert _count(table) == expected, f"head: {table}"
        assert _count("notes") == 2
        assert _present("passkeys") and _present("recovery_codes") and _present("used_tokens")

        downgrade(directory=MIGRATIONS, revision=R_2FA)
        assert not _present("used_tokens")
        downgrade(directory=MIGRATIONS, revision=R_NOTAS)
        assert not _present("passkeys")
        downgrade(directory=MIGRATIONS, revision=R_ATIVIDADES)
        for table, expected in _counts_expected("atividades").items():
            assert _count(table) == expected, f"volta à atividades: {table}"
        assert _count("day_notes") == 1

        downgrade(directory=MIGRATIONS, revision=R_INICIAL)
        assert _count("users") == 2
        assert _count("invite_codes") == 1
        assert not _present("activities")

        upgrade(directory=MIGRATIONS, revision=R_HEAD)
        assert _count("users") == 2
        assert _count("invite_codes") == 1
        assert db.session.execute(text("PRAGMA foreign_keys")).scalar() == 1
        assert db.session.execute(text("PRAGMA foreign_key_check")).fetchall() == []
        db.session.remove()


# --- migrações de teste, em cópia da pasta de migrações (não entram no projeto) -----------


def _extra_migrations(tmp_path, body_upgrade: str, body_downgrade: str = "pass") -> str:
    """Copia migrations/ e adiciona uma revisão nova sobre o head. Devolve a pasta da cópia."""
    target = tmp_path / "migrations"
    shutil.copytree(MIGRATIONS, target, ignore=shutil.ignore_patterns("__pycache__"))
    (target / "versions" / "ffff00001111_teste.py").write_text(
        "from alembic import op\nimport sqlalchemy as sa\n\n"
        "revision = 'ffff00001111'\ndown_revision = '5de6773de6d7'\nbranch_labels = None\ndepends_on = None\n\n\n"
        f"def upgrade():\n    {body_upgrade}\n\n\ndef downgrade():\n    {body_downgrade}\n",
        encoding="utf-8",
    )
    return str(target)


def test_migration_that_recreates_users_loses_nothing(file_app, tmp_path):
    folder = _extra_migrations(
        tmp_path,
        "with op.batch_alter_table('users') as b:\n        b.drop_column('city_timezone')",
        "with op.batch_alter_table('users') as b:\n        b.add_column(sa.Column('city_timezone', sa.String(64), nullable=True))",
    )
    with file_app.app_context():
        upgrade(directory=MIGRATIONS, revision=R_INICIAL)
        _seed_users()
        upgrade(directory=MIGRATIONS, revision=R_ATIVIDADES)
        _seed_activities()
        upgrade(directory=MIGRATIONS, revision=R_HEAD)

        upgrade(directory=folder, revision="ffff00001111")  # recria users com FK ligada no SQLite
        assert _count("users") == 2
        assert _count("activities") == 1
        assert _count("activity_exceptions") == 1
        assert _count("notes") == 0

        downgrade(directory=folder, revision=R_HEAD)
        assert _count("users") == 2
        assert _count("activities") == 1
        db.session.remove()


def test_failed_migration_leaves_database_exactly_as_it_was(file_app, tmp_path):
    folder = _extra_migrations(
        tmp_path,
        "op.create_table('teste_falha', sa.Column('id', sa.Integer(), primary_key=True))\n"
        "    op.execute(\"UPDATE users SET first_name = 'Mudou' WHERE id = 1\")\n"
        "    raise RuntimeError('falha no meio')",
    )
    with file_app.app_context():
        upgrade(directory=MIGRATIONS, revision=R_HEAD)
        _seed_users()
        _seed_activities()
        before = db.session.execute(text("SELECT id, first_name FROM users ORDER BY id")).fetchall()

        # Flask-Migrate registra o erro e encerra com SystemExit; o banco é o que importa.
        with pytest.raises(SystemExit):
            upgrade(directory=folder, revision="ffff00001111")
        db.session.remove()

        assert not _present("teste_falha")  # o DDL do início também foi desfeito
        assert db.session.execute(text("SELECT id, first_name FROM users ORDER BY id")).fetchall() == before
        assert _count("activities") == 1
        version = db.session.execute(text("SELECT version_num FROM alembic_version")).scalar()
        assert version == R_HEAD
        assert db.session.execute(text("PRAGMA foreign_keys")).scalar() == 1
        db.session.remove()


def test_new_foreign_key_violation_aborts_and_rolls_back(file_app, tmp_path):
    folder = _extra_migrations(
        tmp_path,
        "op.execute(\"INSERT INTO categories (id,user_id,name,name_key,color,position,created_at,updated_at) "
        "VALUES (99, 555, 'Órfã', 'orfa', '#111111', 0, '2026-01-01', '2026-01-01')\")",
    )
    with file_app.app_context():
        upgrade(directory=MIGRATIONS, revision=R_HEAD)
        _seed_users()
        db.session.remove()

        with pytest.raises(SystemExit):
            upgrade(directory=folder, revision="ffff00001111")
        db.session.remove()

        assert _count("categories") == 0  # a linha órfã não ficou
        version = db.session.execute(text("SELECT version_num FROM alembic_version")).scalar()
        assert version == R_HEAD
        assert db.session.execute(text("PRAGMA foreign_keys")).scalar() == 1
        db.session.remove()
