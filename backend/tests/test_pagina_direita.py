"""Região "pagina-direita" dos adesivos soltos: aceita pela API e pelo banco, e a migração d4a7f2c9e1b3
(upgrade e downgrade com adesivos gravados; nenhuma linha some, índices, chaves e outros CHECKs ficam)."""

import pytest
from flask_migrate import downgrade, upgrade
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app import create_app
from config import TestingConfig
from extensions import db

SOLTOS = "/api/v1/page-stickers"
R_ANTERIOR = "c9e3b7a1d2f4"
R_NOVA = "d4a7f2c9e1b3"
REGIOES_ANTIGAS_USADAS = ["cabecalho", "cabecalho-direita", "horas", "postits", "semana-dia-6"]

@pytest.fixture
def file_app(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "pagina_direita.db").as_posix()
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

def _seed_adesivos():
    _run("INSERT INTO users (id,email,password_hash,first_name,last_name,is_admin,session_version,week_start,created_at) "
         "VALUES (1,'ana@exemplo.com','x','Ana','',1,1,0,'2026-01-01 00:00:00')")
    for i, regiao in enumerate(REGIOES_ANTIGAS_USADAS, start=1):
        _run("INSERT INTO page_stickers (id,user_id,page_type,anchor,region,x,y,size,rotation,z_order,emoji,created_at,updated_at) "
             "VALUES (:id,1,'dia','2027-03-10',:regiao,0.25,0.75,'medio',0,0,'🌟','2026-01-01 00:00:00','2026-01-01 00:00:00')",
             id=i, regiao=regiao)

def _checks_da_tabela():
    sql = db.session.execute(text("SELECT sql FROM sqlite_master WHERE type='table' AND name='page_stickers'")).scalar()
    return sql

def _indices():
    return {row[0] for row in db.session.execute(text("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='page_stickers'"))}

def _fks():
    return db.session.execute(text("PRAGMA foreign_key_list(page_stickers)")).fetchall()

def _inserir_regiao(regiao, id_):
    _run("INSERT INTO page_stickers (id,user_id,page_type,anchor,region,x,y,size,rotation,z_order,emoji,created_at,updated_at) "
         "VALUES (:id,1,'dia','2027-03-10',:regiao,0.5,0.5,'medio',0,0,'⭐','2026-01-01 00:00:00','2026-01-01 00:00:00')",
         id=id_, regiao=regiao)

def test_api_aceita_a_regiao_pagina_direita(make_user):
    c = make_user("ana@exemplo.com")
    corpo = {"tipo": "dia", "data": "2026-03-05", "emoji": "🌻", "regiao": "pagina-direita", "x": 0.9, "y": 0.1}
    resp = c.post(SOLTOS, json=corpo)
    assert resp.status_code == 201, resp.get_json()
    assert resp.get_json()["regiao"] == "pagina-direita"

def test_api_recusa_regiao_inexistente(make_user):
    c = make_user("ana@exemplo.com")
    corpo = {"tipo": "dia", "data": "2026-03-05", "emoji": "🌻", "regiao": "pagina-esquerda", "x": 0.5, "y": 0.5}
    assert c.post(SOLTOS, json=corpo).status_code in (400, 422)

def test_migracao_sobe_com_dados_e_desce_convertendo_para_postits(file_app):
    with file_app.app_context():
        upgrade(revision=R_ANTERIOR)
        _seed_adesivos()
        antes = _count("page_stickers")
        indices_antes = _indices()
        fks_antes = [tuple(r)[2:4] for r in _fks()]
        checks_antes = [linha for linha in _checks_da_tabela().split(",") if "CHECK" in linha]

        upgrade(revision=R_NOVA)
        assert _count("page_stickers") == antes == len(REGIOES_ANTIGAS_USADAS)
        assert _indices() == indices_antes
        assert [tuple(r)[2:4] for r in _fks()] == fks_antes
        sql_depois = _checks_da_tabela()
        for trecho in ("size IN", "x >= 0", "rotation >= -180", "z_order >= 0", "page_type IN"):
            assert trecho in sql_depois, trecho
        assert len([linha for linha in sql_depois.split(",") if "CHECK" in linha]) == len(checks_antes)
        assert "pagina-direita" in sql_depois
        regioes = [r[0] for r in db.session.execute(text("SELECT region FROM page_stickers ORDER BY id")).fetchall()]
        assert regioes == REGIOES_ANTIGAS_USADAS

        _inserir_regiao("pagina-direita", 100)
        with pytest.raises(IntegrityError):
            _inserir_regiao("pagina-inexistente", 101)
        db.session.rollback()
        _run("DELETE FROM page_stickers WHERE id=100")

        downgrade(revision=R_ANTERIOR)
        assert _count("page_stickers") == antes
        assert _indices() == indices_antes
        assert [tuple(r)[2:4] for r in _fks()] == fks_antes
        assert "pagina-direita" not in _checks_da_tabela()
        with pytest.raises(IntegrityError):
            _inserir_regiao("pagina-direita", 200)
        db.session.rollback()

        upgrade(revision=R_NOVA)
        assert _count("page_stickers") == antes

def test_downgrade_nao_perde_adesivo_da_pagina_direita(file_app):
    with file_app.app_context():
        upgrade(revision=R_NOVA)
        _seed_adesivos()
        _inserir_regiao("pagina-direita", 50)
        _inserir_regiao("pagina-direita", 51)
        antes = _count("page_stickers")

        downgrade(revision=R_ANTERIOR)
        assert _count("page_stickers") == antes
        convertidos = db.session.execute(text("SELECT COUNT(*) FROM page_stickers WHERE region='postits' AND id IN (50,51)")).scalar()
        assert convertidos == 2
        assert db.session.execute(text("SELECT COUNT(*) FROM page_stickers WHERE region='pagina-direita'")).scalar() == 0
