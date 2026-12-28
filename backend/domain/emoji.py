"""Adesivos (emoji): validação de exatamente um emoji, em um grafema.

Aceita: emoji simples, variação FE0F, tom de pele, sequência ZWJ (família, profissão),
bandeira (dois indicadores regionais), keycap (1, #, *) e etiquetas de subdivisão de bandeira.
Recusa texto comum, letras, números soltos, HTML e sequências de mais de um emoji.
"""

import re

MAX_STICKER_BYTES = 64

# Pictográficos (faixas aproximadas de Extended_Pictographic). Ausentes do intervalo: letras, dígitos, pontuação.
_PICTOGRAPHIC = (
    "\u00a9\u00ae\u203c\u2049\u2122\u2139\u2194-\u2199\u21a9\u21aa\u231a\u231b\u2328\u23cf\u23e9-\u23f3"
    "\u23f8-\u23fa\u24c2\u25aa\u25ab\u25b6\u25c0\u25fb-\u25fe\u2600-\u27bf\u2934\u2935\u2b05-\u2b07"
    "\u2b1b\u2b1c\u2b50\u2b55\u3030\u303d\u3297\u3299\U0001f000-\U0001f1e5\U0001f200-\U0001faff"
)
_MODIFIERS = "\ufe0f\U0001f3fb-\U0001f3ff"
_TAGS = "\U000e0020-\U000e007f"
_ITEM = (
    r"(?:[\U0001f1e6-\U0001f1ff]{2}"
    r"|[0-9#*]\ufe0f?\u20e3"
    rf"|[{_PICTOGRAPHIC}][{_MODIFIERS}]*[{_TAGS}]*\u20e3?)"
)
_CLUSTER = re.compile(rf"^{_ITEM}(?:\u200d{_ITEM})*$")


def is_single_emoji(value: str) -> bool:
    """True quando o texto é um único emoji (um grafema), dentro do limite de bytes."""
    if not value or len(value.encode("utf-8")) > MAX_STICKER_BYTES:
        return False
    return _CLUSTER.fullmatch(value) is not None
