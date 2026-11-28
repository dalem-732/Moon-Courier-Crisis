from __future__ import annotations

import json
import math
import os
import secrets
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Generator

from .config import PROJECT_ROOT

SCHEMA_VERSION = 2
SESSION_TTL_DAYS = 30

ZONES: dict[str, dict[str, float | str]] = {
    "crater_flats": {"battery_mult": 1.0, "risk": 0.05, "label": "Crater Flats"},
    "ridge": {"battery_mult": 1.3, "risk": 0.18, "label": "Ridge"},
    "dark_side": {"battery_mult": 1.7, "risk": 0.32, "label": "Dark Side"},
}

MAP_MIN_X, MAP_MAX_X = 16.0, 624.0
MAP_MIN_Y, MAP_MAX_Y = 24.0, 390.0
BASE_X, BASE_Y = 48.0, 338.0
MAX_DAYS = 5
TICKS_PER_DAY = 4
START_CREDITS = 200
START_RATING = 100

SEED_ROVERS: list[tuple[str, float, float]] = [
    ("Luna-1", 100.0, 40.0),
    ("Luna-2", 85.0, 55.0),
    ("Atlas", 70.0, 80.0),
]

ORDER_TEMPLATES: list[dict[str, float | int | str]] = [
    {"title": "Oxygen packs", "weight": 15.0, "reward": 60, "urgency": 6, "zone": "crater_flats"},
    {"title": "Med kits", "weight": 25.0, "reward": 90, "urgency": 5, "zone": "crater_flats"},
    {"title": "Solar cells", "weight": 35.0, "reward": 110, "urgency": 8, "zone": "ridge"},
    {"title": "Drill cores", "weight": 50.0, "reward": 160, "urgency": 10, "zone": "ridge"},
    {"title": "Dark-side beacons", "weight": 45.0, "reward": 220, "urgency": 12, "zone": "dark_side"},
    {"title": "Habitat module", "weight": 120.0, "reward": 500, "urgency": 20, "zone": "dark_side"},
]

SEED_ORDERS: list[tuple[str, float, float, float]] = [
    ("Oxygen packs", 0.0, 220.0, 200.0),
    ("Solar cells", 0.05, 340.0, 140.0),
    ("Med kits", 0.0, 180.0, 120.0),
    ("Drill cores", 0.08, 420.0, 220.0),
    ("Dark-side beacons", 0.1, 480.0, 80.0),
    ("Habitat module", 0.15, 520.0, 160.0),
]

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS game_state (
    session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
    day INTEGER NOT NULL,
    tick INTEGER NOT NULL,
    credits INTEGER NOT NULL,
    rating INTEGER NOT NULL,
    status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rovers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    battery REAL NOT NULL,
    capacity REAL NOT NULL,
    status TEXT NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    at_base INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    weight REAL NOT NULL,
    reward INTEGER NOT NULL,
    urgency INTEGER NOT NULL,
    deadline_tick INTEGER NOT NULL,
    risk REAL NOT NULL,
    zone TEXT NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    rover_id INTEGER NOT NULL REFERENCES rovers(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    ticks_remaining INTEGER NOT NULL,
    battery_cost REAL NOT NULL,
    fail_chance REAL NOT NULL,
    started_tick INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    tick INTEGER NOT NULL,
    day INTEGER NOT NULL,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    params TEXT NOT NULL DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS ix_rovers_session ON rovers(session_id);
CREATE INDEX IF NOT EXISTS ix_orders_session ON orders(session_id);
CREATE INDEX IF NOT EXISTS ix_deliveries_session ON deliveries(session_id, status);
CREATE INDEX IF NOT EXISTS ix_events_session ON events(session_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_active_delivery_order
    ON deliveries(order_id) WHERE status = 'en_route';
CREATE UNIQUE INDEX IF NOT EXISTS ux_active_delivery_rover
    ON deliveries(rover_id) WHERE status = 'en_route';
"""

LEGACY_TABLES = ("events", "deliveries", "orders", "rovers", "game_state", "sessions")


def db_path() -> Path:
    raw = os.environ.get("MOON_DB_PATH", "").strip()
    return Path(raw) if raw else PROJECT_ROOT / "data" / "moon_courier.db"


def _connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


@contextmanager
def get_conn() -> Generator[sqlite3.Connection, None, None]:
    conn = _connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.execute("COMMIT")
    except BaseException:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


def init_db() -> None:
    conn = _connect()
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        if version != SCHEMA_VERSION:
            conn.execute("PRAGMA foreign_keys = OFF")
            for table in LEGACY_TABLES:
                conn.execute(f"DROP TABLE IF EXISTS {table}")
            conn.execute("PRAGMA foreign_keys = ON")
        conn.executescript(SCHEMA)
        conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    finally:
        conn.close()


def distance(x1: float, y1: float, x2: float, y2: float) -> float:
    return math.hypot(x2 - x1, y2 - y1)


def zone_risk(zone: str) -> float:
    return float(ZONES[zone]["risk"])


def zone_battery_mult(zone: str) -> float:
    return float(ZONES[zone]["battery_mult"])


def template_by_title(title: str) -> dict[str, float | int | str]:
    for tpl in ORDER_TEMPLATES:
        if tpl["title"] == title:
            return tpl
    raise KeyError(title)


def new_session_id() -> str:
    return secrets.token_urlsafe(24)


def purge_stale_sessions(conn: sqlite3.Connection) -> None:
    conn.execute(
        "DELETE FROM sessions WHERE last_seen < datetime('now', ?)",
        (f"-{SESSION_TTL_DAYS} days",),
    )


def create_session(conn: sqlite3.Connection) -> str:
    purge_stale_sessions(conn)
    session_id = new_session_id()
    conn.execute("INSERT INTO sessions (id) VALUES (?)", (session_id,))
    seed_game(conn, session_id)
    return session_id


def touch_session(conn: sqlite3.Connection, session_id: str) -> bool:
    cur = conn.execute(
        "UPDATE sessions SET last_seen = datetime('now') WHERE id = ?",
        (session_id,),
    )
    return cur.rowcount > 0


def log_event(
    conn: sqlite3.Connection,
    session_id: str,
    kind: str,
    message: str,
    params: dict[str, str | int | float] | None = None,
) -> None:
    state = conn.execute(
        "SELECT day, tick FROM game_state WHERE session_id = ?", (session_id,)
    ).fetchone()
    day = state["day"] if state else 1
    tick = state["tick"] if state else 0
    conn.execute(
        "INSERT INTO events (session_id, tick, day, kind, message, params) VALUES (?, ?, ?, ?, ?, ?)",
        (session_id, tick, day, kind, message, json.dumps(params or {}, ensure_ascii=False)),
    )


def seed_game(conn: sqlite3.Connection, session_id: str) -> None:
    for table in ("events", "deliveries", "orders", "rovers", "game_state"):
        conn.execute(f"DELETE FROM {table} WHERE session_id = ?", (session_id,))

    conn.execute(
        """
        INSERT INTO game_state (session_id, day, tick, credits, rating, status)
        VALUES (?, 1, 0, ?, ?, 'playing')
        """,
        (session_id, START_CREDITS, START_RATING),
    )

    for name, battery, capacity in SEED_ROVERS:
        conn.execute(
            """
            INSERT INTO rovers (session_id, name, battery, capacity, status, x, y, at_base)
            VALUES (?, ?, ?, ?, 'idle', ?, ?, 1)
            """,
            (session_id, name, battery, capacity, BASE_X, BASE_Y),
        )

    for title, risk_bonus, x, y in SEED_ORDERS:
        tpl = template_by_title(title)
        zone = str(tpl["zone"])
        urgency = int(tpl["urgency"])
        conn.execute(
            """
            INSERT INTO orders (
                session_id, title, weight, reward, urgency, deadline_tick, risk, zone, x, y, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
            """,
            (
                session_id,
                title,
                float(tpl["weight"]),
                int(tpl["reward"]),
                urgency,
                urgency,
                min(0.95, zone_risk(zone) + risk_bonus),
                zone,
                x,
                y,
            ),
        )

    log_event(conn, session_id, "system", "New shift started. Deliver rations before deadlines.")
