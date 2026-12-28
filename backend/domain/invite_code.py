"""Código de convite: geração e normalização. Função pura, sem banco."""

import secrets

# Alfabeto sem caracteres ambíguos: sem I, O (parecem 1 e 0) e sem 0 e 1.
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
GROUP_COUNT = 3
GROUP_SIZE = 4
CODE_LENGTH = GROUP_COUNT * GROUP_SIZE  # 12 caracteres úteis


def generate_code() -> str:
    """Gera um código no formato XXXX-XXXX-XXXX usando secrets (aleatório criptográfico)."""
    groups = [
        "".join(secrets.choice(ALPHABET) for _ in range(GROUP_SIZE))
        for _ in range(GROUP_COUNT)
    ]
    return "-".join(groups)


def normalize_code(raw: object) -> str:
    """Aceita minúsculas, espaços e hífens. Devolve o código no formato canônico ou "" se inválido."""
    if not isinstance(raw, str):
        return ""
    cleaned = "".join(ch for ch in raw.upper() if not ch.isspace() and ch != "-")
    if len(cleaned) != CODE_LENGTH or any(ch not in ALPHABET for ch in cleaned):
        return ""
    return "-".join(
        cleaned[i : i + GROUP_SIZE] for i in range(0, CODE_LENGTH, GROUP_SIZE)
    )
