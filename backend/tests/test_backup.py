"""Backup do SQLite: copia com WAL e mantém só os N mais recentes."""

import sqlite3

import pytest

from backup_db import backup_database


@pytest.fixture
def wal_db(tmp_path):
    path = tmp_path / "app.db"
    conn = sqlite3.connect(str(path))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("CREATE TABLE notas (texto TEXT)")
    conn.execute("INSERT INTO notas VALUES ('dado no wal')")
    conn.commit()  # fica no arquivo -wal até o checkpoint
    yield path
    conn.close()


def test_backup_copies_committed_rows_in_wal_mode(wal_db, tmp_path):
    target = backup_database(wal_db, tmp_path / "backups", keep=5)

    rows = sqlite3.connect(str(target)).execute("SELECT texto FROM notas").fetchall()
    assert rows == [("dado no wal",)]


def test_backup_keeps_only_the_most_recent(wal_db, tmp_path):
    folder = tmp_path / "backups"
    made = [backup_database(wal_db, folder, keep=5) for _ in range(7)]

    remaining = sorted(p.name for p in folder.glob("app-*.db"))
    assert len(remaining) == 5
    assert remaining == sorted(p.name for p in made[-5:])


def test_backup_fails_when_database_is_missing(tmp_path):
    with pytest.raises(FileNotFoundError):
        backup_database(tmp_path / "nao-existe.db", tmp_path / "backups")


def test_origem_corrompida_nao_deixa_arquivo_parcial_e_levanta_backup_error(tmp_path):
    """Várias tentativas com a origem corrompida: BackupError em cada uma, nenhum arquivo parcial, backups bons ficam."""
    from backup_db import BackupError

    pasta = tmp_path / "diarios"
    bom = tmp_path / "bom.db"
    _cria_banco_simples(bom)
    backup_database(bom, pasta, keep=5)
    backup_database(bom, pasta, keep=5)
    antes = sorted(p.name for p in pasta.iterdir())
    assert len(antes) == 2

    ruim = tmp_path / "ruim.db"
    ruim.write_bytes(b"\xff" * 8192)  # não é SQLite

    for _ in range(3):
        with pytest.raises(BackupError):
            backup_database(ruim, pasta, keep=5)

    assert sorted(p.name for p in pasta.iterdir()) == antes  # nada novo: nem parcial, nem -wal/-shm
    assert all(sqlite3.connect(str(pasta / nome)).execute("SELECT texto FROM notas").fetchall() for nome in antes)


def _cria_banco_simples(path):
    conn = sqlite3.connect(str(path))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("CREATE TABLE notas (texto TEXT)")
    conn.execute("INSERT INTO notas VALUES ('ficticia')")
    conn.commit()
    conn.close()
