"""Criptografia em repouso do segredo TOTP (users.totp_secret). Usado só por services/two_factor_service.py.

A chave Fernet sai da SECRET_KEY por HKDF-SHA256 com salt e info fixos próprios do 2FA, para não usar a
SECRET_KEY crua. Trocar a SECRET_KEY muda a chave: decrypt() então falha com InvalidToken, e o 2FA
precisa ser desativado e ativado de novo (ver docs/api-contract.md e .env.example).
"""

import base64

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from flask import current_app

__all__ = ["InvalidToken", "encrypt", "decrypt"]

_HKDF_SALT = b"caderno.2fa.totp.v1"
_HKDF_INFO = b"totp-secret-fernet"


def _fernet() -> Fernet:
    secret_key = current_app.config["SECRET_KEY"]
    raw = HKDF(algorithm=hashes.SHA256(), length=32, salt=_HKDF_SALT, info=_HKDF_INFO).derive(
        secret_key.encode("utf-8")
    )
    return Fernet(base64.urlsafe_b64encode(raw))


def encrypt(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt(token: str) -> str:
    """Devolve o texto puro. Lança InvalidToken se a chave mudou ou o valor foi alterado."""
    return _fernet().decrypt(token.encode("ascii")).decode("utf-8")
