"""Restauração do SQLite a partir de uma cópia feita por backup_db.py.

Uso (com o app PARADO):
  python restore_db.py <backup.db> <banco_atual.db> <pasta_de_seguranca>

Ordem: confere a integridade da cópia; guarda o banco atual na pasta de segurança; grava a cópia num
arquivo temporário ao lado do banco e troca de uma vez (os.replace); confere de novo.
- Banco atual íntegro: guardado com backup_db (cópia conferida).
- Banco atual danificado: não passa na conferência, então é guardado como cópia bruta
  (arquivo, -wal e -shm) com nome "app-danificado-...". A restauração segue.
- Cópia de backup danificada: nada é alterado.
- Se a conferência final falhar, o banco de antes volta sem -wal/-shm misturados.
"""

import argparse
import os
import shutil
import sqlite3
from datetime import datetime
from pathlib import Path

from backup_db import SUFFIX, BackupError, backup_database, check_integrity

SAFETY_KEEP = 10
SIDECARS = ("-wal", "-shm")


def _apaga_sidecars(target: Path) -> None:
    for suffix in SIDECARS:
        Path(f"{target}{suffix}").unlink(missing_ok=True)


def _copia_bruta(origem: Path, destino: Path) -> None:
    """Copia o arquivo e os -wal/-shm que existirem, do jeito que estão no disco."""
    _apaga_sidecars(destino)
    shutil.copyfile(origem, destino)
    for suffix in SIDECARS:
        src = Path(f"{origem}{suffix}")
        if src.is_file():
            shutil.copyfile(src, Path(f"{destino}{suffix}"))


def _renomeia_bruta(origem: Path, destino: Path) -> None:
    origem.replace(destino)
    for suffix in SIDECARS:
        src = Path(f"{origem}{suffix}")
        if src.is_file():
            src.replace(Path(f"{destino}{suffix}"))


def _guarda_banco_atual(target: Path, safety_dir: Path, keep: int) -> Path:
    """Guarda o banco atual. Íntegro: cópia conferida (backup_db). Danificado: cópia bruta com nome de danificado."""
    safety_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    # A cópia bruta sai ANTES da conferência: abrir um banco danificado pode apagar o -wal de lixo.
    bruto = safety_dir / f".atual-{stamp}{SUFFIX}"
    _copia_bruta(target, bruto)
    antes = set(safety_dir.iterdir())
    try:
        guardado = backup_database(target, safety_dir, keep=keep)
    except (BackupError, sqlite3.DatabaseError):
        # Remove o arquivo parcial que a tentativa deixou, sem mexer no que já existia.
        for novo in set(safety_dir.iterdir()) - antes - {bruto}:
            novo.unlink(missing_ok=True)
        danificado = safety_dir / f"app-danificado-{stamp}{SUFFIX}"
        _renomeia_bruta(bruto, danificado)
        return danificado
    # Conferido e guardado: a cópia bruta não é mais necessária.
    _apaga_sidecars(bruto)
    bruto.unlink(missing_ok=True)
    return guardado


def restore_database(backup: Path, target: Path, safety_dir: Path, keep: int = SAFETY_KEEP) -> Path | None:
    """Troca `target` pelo conteúdo de `backup`. Devolve a cópia de segurança do banco anterior (ou None)."""
    if not backup.is_file():
        raise FileNotFoundError(f"Backup não encontrado: {backup}")
    check_integrity(backup)  # lança BackupError antes de tocar no banco atual

    safety = _guarda_banco_atual(target, safety_dir, keep) if target.is_file() else None

    temp = target.with_name(target.name + ".restaurando")
    temp.unlink(missing_ok=True)
    shutil.copyfile(backup, temp)
    # Com o app parado, o WAL do banco antigo já está na cópia de segurança; sem ele, o banco restaurado não recebe lixo.
    _apaga_sidecars(target)
    os.replace(temp, target)
    try:
        check_integrity(target)
    except BackupError:
        # Não deixa um banco quebrado no lugar. Devolve a cópia de segurança, sem -wal/-shm de outro banco.
        _apaga_sidecars(target)
        if safety is not None:
            _copia_bruta(safety, target)
        raise
    return safety


def main() -> int:
    parser = argparse.ArgumentParser(description="Restaura o banco SQLite a partir de um backup.")
    parser.add_argument("backup", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("safety_dir", type=Path)
    args = parser.parse_args()
    safety = restore_database(args.backup, args.target, args.safety_dir)
    print(f"Restaurado de {args.backup}.")
    print(f"Banco anterior guardado em: {safety}" if safety else "Não havia banco anterior para guardar.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
