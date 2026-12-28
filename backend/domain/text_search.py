"""Normalização de texto para busca: sem acento, sem caixa e com curingas escapados."""

import unicodedata


def fold(text: str) -> str:
    """Minúsculas (casefold) e sem acento. 'Médico' vira 'medico'."""
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return stripped.casefold().strip()


def escape_like(term: str) -> str:
    """Escapa \\, % e _ para usar em LIKE com ESCAPE '\\'."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
