"""Ida e volta de backup e restauração com dados fictícios em banco temporário (nunca backend/instance)."""

import os
import sqlite3
from pathlib import Path
from datetime import datetime, timedelta

import pytest

from backup_db import BackupError, backup_database, check_integrity, copy_weekly_if_due, prune
from restore_db import restore_database


def _cria_banco(path, linhas):
    conn = sqlite3.connect(str(path))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("CREATE TABLE notas (texto TEXT)")
    conn.executemany("INSERT INTO notas VALUES (?)", [(t,) for t in linhas])
    conn.commit()  # fica no arquivo -wal até o checkpoint
    conn.close()


def _textos(path):
    conn = sqlite3.connect(str(path))
    try:
        return sorted(r[0] for r in conn.execute("SELECT texto FROM notas"))
    finally:
        conn.close()


@pytest.fixture
def banco(tmp_path):
    path = tmp_path / "app.db"
    _cria_banco(path, ["ficticia-1", "ficticia-2"])
    return path


def test_ida_e_volta_restaura_o_estado_do_backup(banco, tmp_path):
    copia = backup_database(banco, tmp_path / "diarios", keep=7)

    # Depois do backup, o banco muda: uma linha nova e uma apagada.
    conn = sqlite3.connect(str(banco))
    conn.execute("INSERT INTO notas VALUES ('ficticia-3-depois')")
    conn.execute("DELETE FROM notas WHERE texto = 'ficticia-1'")
    conn.commit()
    conn.close()
    assert _textos(banco) == ["ficticia-2", "ficticia-3-depois"]

    seguranca = tmp_path / "antes-da-restauracao"
    anterior = restore_database(copia, banco, seguranca)

    assert _textos(banco) == ["ficticia-1", "ficticia-2"]
    # A copia de segurança guarda o estado de antes da restauração (inclusive a linha nova).
    assert anterior is not None and anterior.parent == seguranca
    assert _textos(anterior) == ["ficticia-2", "ficticia-3-depois"]


def test_restaura_sem_banco_anterior(tmp_path):
    origem = tmp_path / "origem.db"
    _cria_banco(origem, ["ficticia-unica"])
    copia = backup_database(origem, tmp_path / "diarios")
    destino = tmp_path / "novo" / "app.db"
    destino.parent.mkdir()

    assert restore_database(copia, destino, tmp_path / "seguranca") is None
    assert _textos(destino) == ["ficticia-unica"]


def test_backup_corrompido_nao_toca_no_banco_atual(banco, tmp_path):
    ruim = tmp_path / "ruim.db"
    ruim.write_bytes(b"isto nao e um sqlite" * 50)
    antes = _textos(banco)

    with pytest.raises(BackupError):
        restore_database(ruim, banco, tmp_path / "seguranca")

    assert _textos(banco) == antes
    assert not (tmp_path / "seguranca").exists()


def test_check_integrity_aceita_copia_valida(banco, tmp_path):
    copia = backup_database(banco, tmp_path / "diarios")
    check_integrity(copia)  # não lança


def test_copia_semanal_so_quando_a_ultima_tem_seis_dias(banco, tmp_path):
    copia = backup_database(banco, tmp_path / "diarios")
    semanal = tmp_path / "semanais"
    agora = datetime.now()

    primeira = copy_weekly_if_due(copia, semanal, keep=4, now=agora)
    assert primeira is not None and primeira.is_file()

    # Recente (1 dia depois): não copia de novo.
    assert copy_weekly_if_due(copia, semanal, keep=4, now=agora + timedelta(days=1)) is None

    # Passados 6 dias: copia.
    depois = agora + timedelta(days=6)
    assert copy_weekly_if_due(copia, semanal, keep=4, now=depois) is not None


def test_copia_semanal_mantem_so_as_quatro_ultimas(banco, tmp_path):
    copia = backup_database(banco, tmp_path / "diarios")
    semanal = tmp_path / "semanais"
    agora = datetime.now()
    for semana in range(6):
        quando = agora + timedelta(days=7 * semana)
        # Simula uma copia por semana: o nome vem da copia diária, a data vem de "agora".
        destino = semanal / f"app-{semana:02d}.db"
        semanal.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(copia.read_bytes())
        os.utime(destino, (quando.timestamp(), quando.timestamp()))

    prune(semanal, 4)
    assert sorted(p.name for p in semanal.glob("app-*.db")) == ["app-02.db", "app-03.db", "app-04.db", "app-05.db"]


def test_banco_atual_danificado_nao_impede_a_restauracao(tmp_path):
    """Banco atual corrompido + backup íntegro: a restauração segue e o banco danificado fica guardado em bruto."""
    origem = tmp_path / "origem.db"
    _cria_banco(origem, ["ficticia-do-backup"])
    copia = backup_database(origem, tmp_path / "diarios")

    destino = tmp_path / "app.db"
    _cria_banco(destino, ["ficticia-antiga"])
    # Corrompe o banco atual: sobrescreve o arquivo inteiro e deixa um -wal de lixo ao lado.
    destino.write_bytes(b"\x00\xff" * 4096)
    Path(f"{destino}-wal").write_bytes(b"lixo-wal" * 100)
    seguranca = tmp_path / "antes-da-restauracao"

    anterior = restore_database(copia, destino, seguranca)

    assert _textos(destino) == ["ficticia-do-backup"]
    assert anterior is not None and anterior.name.startswith("app-danificado-")
    # Cópia bruta: o arquivo e o -wal de lixo foram guardados para análise.
    assert anterior.read_bytes() == b"\x00\xff" * 4096
    assert Path(f"{anterior}-wal").read_bytes() == b"lixo-wal" * 100
    assert not Path(f"{destino}-wal").exists()


def test_conferencia_final_falhando_devolve_o_banco_sem_sidecars_misturados(tmp_path, monkeypatch):
    """Se a conferência do banco restaurado falha, volta o banco de antes e nenhum -wal/-shm novo fica no lugar."""
    import restore_db

    origem = tmp_path / "origem.db"
    _cria_banco(origem, ["ficticia-do-backup"])
    copia = backup_database(origem, tmp_path / "diarios")

    destino = tmp_path / "app.db"
    _cria_banco(destino, ["ficticia-antiga"])
    antes = _textos(destino)

    original = restore_db.check_integrity
    chamadas = {"n": 0}

    def conferencia_falsa(caminho):
        chamadas["n"] += 1
        if chamadas["n"] == 1:
            return original(caminho)  # confere o backup de origem
        # Conferência final: simula o -wal/-shm deixados pelo banco devolvido e a falha.
        Path(f"{destino}-wal").write_bytes(b"sujo")
        Path(f"{destino}-shm").write_bytes(b"sujo")
        raise BackupError("falha simulada na conferência final")

    monkeypatch.setattr(restore_db, "check_integrity", conferencia_falsa)

    with pytest.raises(BackupError):
        restore_database(copia, destino, tmp_path / "seguranca")

    assert _textos(destino) == antes
    assert not Path(f"{destino}-wal").exists()
    assert not Path(f"{destino}-shm").exists()
