"""Configurações, catálogo dos 7 cinemas e leitura de variáveis de ambiente."""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Tuple


@dataclass(frozen=True)
class Theater:
    city: str
    city_id: int
    name: str
    theater_id: int
    chain: str


# Catálogo confirmado via GET https://api-content.ingresso.com/v0/theaters
# Regra de exclusão: ignorar Cinépolis JK Iguatemi e qualquer unidade fora desta lista.
THEATERS: Tuple[Theater, ...] = (
    Theater("Santo André (SP)", 45, "Cinemark Atrium", 1173, "Cinemark"),
    Theater("Santo André (SP)", 45, "Cinemark Grand Plaza Shopping", 350, "Cinemark"),
    Theater("Santo André (SP)", 45, "Playarte Multiplex ABC", 599, "PlayArte"),
    Theater("São Bernardo do Campo (SP)", 43, "Cinemark Extra Anchieta", 347, "Cinemark"),
    Theater("São Bernardo do Campo (SP)", 43, "Cinemark Golden Square", 1159, "Cinemark"),
    Theater("São Bernardo do Campo (SP)", 43, "Cinépolis São Bernardo do Campo", 1103, "Cinépolis"),
    Theater("São Bernardo do Campo (SP)", 43, "UCI Metrópole", 1581, "UCI"),
)

DEFAULT_FILTER_TERMS = "azul,inclusiv,adaptad,tea,autis,sensorial"

STANDARD_SESSION_TYPES = frozenset(
    {
        "normal",
        "2d",
        "dublado",
        "legendado",
        "nacional",
        "original",
        "3d",
        "xd",
        "xplus",
        "macro xe",
        "vip",
        "cinematerna",
        "d-box",
        "imax",
        "4dx",
        "laser",
        "atmos",
        "dolby atmos",
        "prime",
        "bradesco prime",
        "screenx",
        "infinity vision",
    }
)


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "sim", "on"}


def _env_int(name: str, default: int, min_value: int = 0, max_value: int = 30) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        return default
    return max(min_value, min(max_value, value))


@dataclass(frozen=True)
class Settings:
    filter_terms: Tuple[str, ...]
    days_ahead: int
    partnership: str
    notify_always: bool
    flag_unknown_types: bool
    deep_scan_titles: bool
    request_timeout: int
    request_pause_min: float
    request_pause_max: float
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    smtp_from: str
    smtp_to: str


def load_settings() -> Settings:
    raw_terms = os.getenv("FILTER_TERMS", "").strip() or DEFAULT_FILTER_TERMS
    terms = tuple(t.strip() for t in raw_terms.split(",") if t.strip())
    partnership = os.getenv("PARTNERSHIP", "home").strip() or "home"
    if partnership not in {"home", "ingresso.com"}:
        partnership = "home"

    return Settings(
        filter_terms=terms,
        days_ahead=_env_int("DAYS_AHEAD", 10, min_value=0, max_value=15),
        partnership=partnership,
        notify_always=_env_bool("NOTIFY_ALWAYS", True),
        flag_unknown_types=_env_bool("FLAG_UNKNOWN_TYPES", True),
        deep_scan_titles=_env_bool("DEEP_SCAN_TITLES", False),
        request_timeout=_env_int("REQUEST_TIMEOUT", 15, min_value=5, max_value=60),
        request_pause_min=0.3,
        request_pause_max=0.5,
        smtp_host=os.getenv("SMTP_HOST", "").strip(),
        smtp_port=_env_int("SMTP_PORT", 587, min_value=1, max_value=65535),
        smtp_user=os.getenv("SMTP_USER", "").strip(),
        smtp_password=os.getenv("SMTP_PASSWORD", "").strip(),
        smtp_from=os.getenv("SMTP_FROM", "").strip(),
        smtp_to=os.getenv("SMTP_TO", "").strip(),
    )
