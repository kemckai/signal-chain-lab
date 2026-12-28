"""Pairing-code authentication for the Signal Chain Lab bridge."""

from __future__ import annotations

import hmac
import os
import secrets
import sys
from pathlib import Path

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
PUBLIC_URL = "wss://apps.eugenekite.com/signal-chain-bridge/ws"


def default_token_file() -> Path:
    env = os.environ.get("SCL_BRIDGE_TOKEN_FILE")
    if env:
        return Path(env).expanduser()
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "SignalChainLab" / "pairing-code"
    return Path.home() / ".config" / "signal-chain-lab" / "pairing-code"


def normalize(value: str) -> str:
    return "".join(value.split()).replace("-", "").upper()


def load_or_create_token(path: Path | None = None) -> str:
    path = path or default_token_file()
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        s = "".join(secrets.choice(ALPHABET) for _ in range(12))
        code = "-".join(s[i:i + 4] for i in range(0, 12, 4))
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            pass
        else:
            with os.fdopen(fd, "w") as f:
                f.write(code + "\n")
    token = path.read_text().strip()
    if len(normalize(token)) < 12:
        raise ValueError(f"Pairing code in {path} must contain at least 12 characters")
    return token


def matches(candidate: object, expected: str | None) -> bool:
    if not expected or not isinstance(candidate, str) or len(candidate) > 256:
        return False
    return hmac.compare_digest(normalize(candidate).encode("utf-8"), normalize(expected).encode("utf-8"))
