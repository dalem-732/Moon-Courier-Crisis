from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _int_env(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be an integer") from exc
    if value <= 0:
        raise RuntimeError(f"{name} must be positive")
    return value


def _bool_env(name: str, default: bool) -> bool:
    raw = os.environ.get(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    env: str
    cors_origins: list[str]
    docs_enabled: bool
    static_dir: Path
    rate_limit_per_minute: int
    session_rate_limit_per_minute: int

    @property
    def is_production(self) -> bool:
        return self.env == "production"


def load_settings() -> Settings:
    env = os.environ.get("APP_ENV", "development").strip().lower() or "development"
    raw_origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
    if env == "production" and "*" in origins:
        raise RuntimeError("CORS_ORIGINS='*' is not allowed when APP_ENV=production")
    static_dir = Path(
        os.environ.get("MOON_STATIC", str(PROJECT_ROOT / "frontend" / "dist"))
    ).resolve()
    return Settings(
        env=env,
        cors_origins=origins,
        docs_enabled=_bool_env("ENABLE_DOCS", env != "production"),
        static_dir=static_dir,
        rate_limit_per_minute=_int_env("RATE_LIMIT_PER_MINUTE", 120),
        session_rate_limit_per_minute=_int_env("SESSION_RATE_LIMIT_PER_MINUTE", 10),
    )
