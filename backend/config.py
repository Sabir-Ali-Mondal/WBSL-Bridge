"""Central backend connection configuration loaded from the repository root."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import dotenv_values, load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env", override=False)
_TEMPLATE = dotenv_values(ROOT_DIR / ".env.example")


def _value(name: str, default: str = "") -> str:
    value = os.getenv(name)
    if value is not None and value.strip():
        return value.strip()
    template_value = _TEMPLATE.get(name)
    if template_value is not None and template_value.strip():
        return template_value.strip()
    return default


def _csv(name: str, default: str = "") -> tuple[str, ...]:
    return tuple(value.strip() for value in _value(name, default).split(",") if value.strip())


def _port(name: str, default: str, legacy_name: str | None = None) -> int:
    raw = os.getenv(name)
    if (raw is None or not raw.strip()) and legacy_name:
        raw = os.getenv(legacy_name)
    if raw is None or not raw.strip():
        raw = _value(name, default)
    try:
        port = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer port, got {raw!r}.") from exc
    if not 1 <= port <= 65535:
        raise ValueError(f"{name} must be between 1 and 65535, got {port}.")
    return port


BACKEND_HOST = _value("WBSL_BACKEND_HOST")
BACKEND_PORT = _port("WBSL_BACKEND_PORT", "", legacy_name="WBSL_PORT")
FRONTEND_HOST = _value("WBSL_FRONTEND_HOST")
FRONTEND_PORT = _port("WBSL_FRONTEND_PORT", "")
BACKEND_SCHEME = _value("WBSL_BACKEND_SCHEME").lower()
if BACKEND_SCHEME not in {"http", "https"}:
    raise ValueError("WBSL_BACKEND_SCHEME must be 'http' or 'https'.")

CORS_ORIGINS = _csv("WBSL_CORS_ORIGINS")
NEXT_ALLOWED_DEV_ORIGINS = _csv("WBSL_NEXT_ALLOWED_DEV_ORIGINS")
PHONE_PUBLIC_BASE_URL = _value("WBSL_PHONE_PUBLIC_BASE_URL").rstrip("/")

LAN_PROBE_HOST = _value("WBSL_LAN_PROBE_HOST")
LAN_PROBE_PORT = _port("WBSL_LAN_PROBE_PORT", "")
CERT_DNS_NAMES = _csv("WBSL_CERT_DNS_NAMES")
CERT_STATIC_IPS = _csv("WBSL_CERT_STATIC_IPS")
LOCAL_AI_HOSTS = frozenset(_csv("WBSL_LOCAL_AI_HOSTS"))

if not BACKEND_HOST:
    raise ValueError("WBSL_BACKEND_HOST must not be empty.")
if not FRONTEND_HOST:
    raise ValueError("WBSL_FRONTEND_HOST must not be empty.")
if not LAN_PROBE_HOST:
    raise ValueError("WBSL_LAN_PROBE_HOST must not be empty.")
if not CORS_ORIGINS:
    raise ValueError("Set at least one origin in WBSL_CORS_ORIGINS.")
if not CERT_DNS_NAMES or not CERT_STATIC_IPS:
    raise ValueError("WBSL_CERT_DNS_NAMES and WBSL_CERT_STATIC_IPS must not be empty.")
if not LOCAL_AI_HOSTS:
    raise ValueError("WBSL_LOCAL_AI_HOSTS must not be empty.")
