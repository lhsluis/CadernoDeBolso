"""Backup do SQLite com a API de backup do sqlite3 (copia também o que está no WAL).

Uso:
  python backup_db.py <arquivo.db> <pasta_diaria> [--keep 7]
  python backup_db.py <arquivo.db> <pasta_diaria> --keep 7 --semanal <pasta_semanal> --keep-semanal 4

- Cada cópia passa por PRAGMA integrity_check. Se falhar, a cópia é apagada e o erro sai com código != 0.
- Mantém só as N cópias mais recentes da pasta (o nome com data e hora ordena sozinho).
- Com --semanal: se a última cópia semanal tem 6 dias ou mais (ou não existe), a cópia de agora também
  vai para essa pasta. Assim, sem depender do dia da semana, ficam as últimas N semanas.
"""

import argparse
import shutil
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path

PREFIX = "app-"
SUFFIX = ".db"
WEEKLY_INTERVAL = timedelta(days=6)


class BackupError(RuntimeError):
    """Cópia ou arquivo de backup que não passou na verificação de integridade."""


def check_integrity(db_path: Path) -> None:
    """Lança BackupError se o arquivo não for um SQLite íntegro (PRAGMA integrity_check)."""
    try:
        conn = sqlite3.connect(str(db_path))
        try:
            resultado = conn.execute("PRAGMA integrity_check").fetchone()[0]
        finally:
            conn.close()
    except sqlite3.DatabaseError as exc:
        raise BackupError(f"{db_path.name} não é um banco SQLite válido: {exc}") from exc
    if resultado != "ok":
        raise BackupError(f"Integridade falhou em {db_path.name}: {resultado}")


def _fecha(*conexoes: sqlite3.Connection | None) -> None:
    for conexao in conexoes:
        if conexao is not None:
            conexao.close()


def _apaga_copia(target: Path) -> None:
    """Apaga a cópia e os arquivos auxiliares do SQLite que possam ter ficado com ela."""
    for sufixo in ("", "-wal", "-shm", "-journal"):
        Path(f"{target}{sufixo}").unlink(missing_ok=True)


def backup_database(db_path: Path, backup_dir: Path, keep: int = 5) -> Path:
    if not db_path.is_file():
        raise FileNotFoundError(f"Banco não encontrado: {db_path}")
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    target = backup_dir / f"{PREFIX}{stamp}{SUFFIX}"
    source = destination = None
    try:
        source = sqlite3.connect(str(db_path))
        destination = sqlite3.connect(str(target))
        source.backup(destination)
    except sqlite3.Error as exc:
        # Origem ilegível (ex.: banco corrompido): fecha tudo, apaga o parcial e avisa com BackupError.
        _fecha(source, destination)
        _apaga_copia(target)
        raise BackupError(f"Não foi possível copiar {db_path.name}: {exc}") from exc
    _fecha(source, destination)
    try:
        check_integrity(target)
    except BackupError:
        _apaga_copia(target)
        raise
    prune(backup_dir, keep)
    return target


def copy_weekly_if_due(backup: Path, weekly_dir: Path, keep: int = 4, now: datetime | None = None) -> Path | None:
    """Copia `backup` para a pasta semanal se a última cópia semanal tem 6 dias ou mais. Devolve o destino ou None."""
    now = now or datetime.now()
    weekly_dir.mkdir(parents=True, exist_ok=True)
    existentes = list(weekly_dir.glob(f"{PREFIX}*{SUFFIX}"))
    if existentes:
        ultima = datetime.fromtimestamp(max(p.stat().st_mtime for p in existentes))
        if now - ultima < WEEKLY_INTERVAL:
            return None
    target = weekly_dir / backup.name
    shutil.copy2(backup, target)
    prune(weekly_dir, keep)
    return target


def prune(backup_dir: Path, keep: int) -> None:
    """Apaga os backups mais antigos, deixando só os `keep` mais recentes."""
    files = sorted(backup_dir.glob(f"{PREFIX}*{SUFFIX}"), key=lambda p: p.name)
    for old in files[: max(0, len(files) - keep)]:
        old.unlink()


def main() -> int:
    parser = argparse.ArgumentParser(description="Backup do banco SQLite.")
    parser.add_argument("db", type=Path)
    parser.add_argument("backup_dir", type=Path)
    parser.add_argument("--keep", type=int, default=5, help="Quantas cópias diárias manter.")
    parser.add_argument("--semanal", type=Path, default=None, help="Pasta das cópias semanais.")
    parser.add_argument("--keep-semanal", type=int, default=4, help="Quantas cópias semanais manter.")
    args = parser.parse_args()
    target = backup_database(args.db, args.backup_dir, args.keep)
    print(target)
    if args.semanal is not None:
        semanal = copy_weekly_if_due(target, args.semanal, args.keep_semanal)
        print(f"semanal: {semanal}" if semanal else "semanal: ainda não é hora (última cópia com menos de 6 dias)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
