"""Migração dos lembretes por push e do sino: só aditiva. Sobe a partir de a4e8d2c1f7b9 COM dados (atividades,
post-its com adesivos e adesivos soltos), passa pela migração de adesivos soltos e chega à cabeça única. Desce de
volta conferindo as contagens em cada passo."""

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from flask_migrate import downgrade, upgrade
from sqlalchemy import inspect, text

from app import create_app
from config import TestingConfig
from extensions import db

R_ANTERIOR = "a4e8d2c1f7b9"  # head antes da adesivos soltos e destas migrações
R_ADESIVOS_SOLTOS = "c5b9e3d7a2f1"
R_NOVA = "c9e3b7a1d2f4"
NOVAS_TABELAS = ["push_subscriptions", "activity_reminders", "reminder_deliveries", "scheduler_leases", "notificacoes"]


@pytest.fixture
def file_app(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "lembretes.db").as_posix()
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


def _tabelas():
    return set(inspect(db.engine).get_table_names())


def _colunas_users():
    return {c["name"] for c in inspect(db.engine).get_columns("users")}


def _seed_com_dados():
    _run("INSERT INTO users (id,email,password_hash,first_name,last_name,is_admin,session_version,week_start,created_at) "
         "VALUES (1,'ana@exemplo.com','x','Ana','',1,1,0,'2026-01-01 00:00:00'),"
         "(2,'bia@exemplo.com','x','Bia','',0,1,1,'2026-01-01 00:00:00')")
    _run("INSERT INTO categories (id,user_id,name,name_key,color,position,created_at,updated_at) "
         "VALUES (1,1,'Saúde','saude','#f4c2c2',0,'2026-01-01 00:00:00','2026-01-01 00:00:00')")
    _run("INSERT INTO activities (id,user_id,title,note,search_key,date,position,category_id,created_at,updated_at) "
         "VALUES (1,1,'Dentista','','dentista','2027-03-10',0,1,'2026-01-01 00:00:00','2026-01-01 00:00:00'),"
         "(2,2,'Academia','','academia','2027-03-11',0,NULL,'2026-01-01 00:00:00','2026-01-01 00:00:00')")
    _run("INSERT INTO notes (id,user_id,scope,date,text,color,position,stickers,created_at,updated_at) "
         "VALUES (1,1,'day','2027-03-10','Levar exames','#f2de9b',0,:adesivos,"
         "'2026-01-01 00:00:00','2026-01-01 00:00:00')", adesivos='[{"emoji": "⭐", "x": 10, "y": 20}]')


def test_upgrade_e_downgrade_com_dados_preservam_tudo(file_app):
    with file_app.app_context():
        upgrade(revision=R_ANTERIOR)
        _seed_com_dados()
        antes = {"users": _count("users"), "activities": _count("activities"),
                 "notes": _count("notes"), "categories": _count("categories")}
        assert not set(NOVAS_TABELAS) & _tabelas()

        upgrade(revision=R_ADESIVOS_SOLTOS)  # migração do ramo: só cria page_stickers
        assert "page_stickers" in _tabelas()
        _run("INSERT INTO page_stickers (id,user_id,page_type,anchor,region,x,y,size,rotation,z_order,emoji,created_at,updated_at) "
             "VALUES (1,1,'dia','2027-03-10','cabecalho',0.5,0.5,'medio',0,0,'🌟','2026-01-01 00:00:00','2026-01-01 00:00:00')")
        assert _count("notes") == antes["notes"] and _count("activities") == antes["activities"]

        upgrade()  # cabeça única: estas migrações
        assert set(NOVAS_TABELAS) <= _tabelas()
        assert {"reminder_tz", "reminder_hide_content"} <= _colunas_users()
        colunas_ar = {c["name"] for c in inspect(db.engine).get_columns("activity_reminders")}
        assert {"attempts", "retry_at", "sino_em"} <= colunas_ar
        assert {c["name"] for c in inspect(db.engine).get_columns("notificacoes")} >= {"serie", "avisos", "read_at"}
        for tabela, n in antes.items():
            assert _count(tabela) == n, tabela
        assert _count("page_stickers") == 1

        # dados novos nas tabelas novas
        _run("INSERT INTO push_subscriptions (id,user_id,endpoint,p256dh,auth,device_name,created_at,updated_at) "
             "VALUES (1,1,'https://fcm.googleapis.com/fcm/send/a','p','a','Chrome','2026-01-01 00:00:00','2026-01-01 00:00:00')")
        _run("INSERT INTO activity_reminders (id,activity_id,user_id,lead,attempts) VALUES (1,1,1,'at',0)")
        _run("INSERT INTO reminder_deliveries (id,subscription_id,activity_id,occurrence_date,lead,created_at) "
             "VALUES (1,1,1,'2027-03-10','at','2027-03-10 17:00:00')")
        _run("INSERT INTO notificacoes (id,user_id,activity_id,occurrence_date,day,title,color,serie,avisos,fire_at,created_at) "
             "VALUES (1,1,1,'2027-03-10','2027-03-10','Dentista','#a9c5a0',0,'at','2027-03-10 17:00:00','2027-03-10 17:00:00')")

        with db.engine.connect() as conexao:
            diferencas = compare_metadata(MigrationContext.configure(conexao), db.metadata)
        nossas = [d for d in diferencas if any(f"'{t}'" in repr(d) or f'"{t}"' in repr(d) for t in NOVAS_TABELAS + ["users", "activity_reminders"])]
        assert nossas == [], nossas

        downgrade(revision=R_ADESIVOS_SOLTOS)  # tira só as destas migrações
        assert not set(NOVAS_TABELAS) & _tabelas()
        assert "reminder_tz" not in _colunas_users()
        assert "page_stickers" in _tabelas()
        for tabela, n in antes.items():
            assert _count(tabela) == n, tabela
        assert _count("page_stickers") == 1

        downgrade(revision=R_ANTERIOR)  # tira a adesivos soltos (com o adesivo dela)
        assert "page_stickers" not in _tabelas()
        for tabela, n in antes.items():
            assert _count(tabela) == n, tabela
        assert db.session.execute(text("SELECT stickers FROM notes WHERE id=1")).scalar().startswith("[{")

        upgrade()  # volta ao head sem erro
        assert set(NOVAS_TABELAS) <= _tabelas() and "page_stickers" in _tabelas()
        for tabela, n in antes.items():
            assert _count(tabela) == n, tabela
