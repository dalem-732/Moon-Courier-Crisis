from __future__ import annotations

import math
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Generator, Optional

ROOT = Path(__file__).resolve().parents[2]
DB_PATH = ROOT / "data" / "moon_courier.db"

# Zone definitions: battery multiplier and base failure chance
ZONES: dict[str, dict[str, float]] = {
    "crater_flats": {"battery_mult": 1.0, "risk": 0.05, "label": "Crater Flats"},
    "ridge": {"battery_mult": 1.3, "risk": 0.18, "label": "Ridge"},
    "dark_side": {"battery_mult": 1.7, "risk": 0.32, "label": "Dark Side"},
}

BASE_X, BASE_Y = 48.0, 338.0
MAX_DAYS = 5
TICKS_PER_DAY = 4
START_CREDITS = 200
START_RATING = 100


SCHEMA = """
CREATE TABLE IF NOT EXISTS game_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    day INTEGER NOT NULL,
    tick INTEGER NOT NULL,
    credits INTEGER NOT NULL,
    rating INTEGER NOT NULL,
    status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rovers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    order_id INTEGER NOT NULL,
    rover_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    ticks_remaining INTEGER NOT NULL,
    battery_cost REAL NOT NULL,
    fail_chance REAL NOT NULL,
    started_tick INTEGER NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (rover_id) REFERENCES rovers(id)
);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tick INTEGER NOT NULL,
    day INTEGER NOT NULL,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);
"""


def ensure_dirs() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)


@contextmanager
def get_conn() -> Generator[sqlite3.Connection, None, None]:
    ensure_dirs()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(SCHEMA)


def row_to_dict(row: Optional[sqlite3.Row]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    return dict(row)


def distance(x1: float, y1: float, x2: float, y2: float) -> float:
    return math.hypot(x2 - x1, y2 - y1)


def log_event(conn: sqlite3.Connection, kind: str, message: str) -> None:
    state = conn.execute("SELECT day, tick FROM game_state WHERE id = 1").fetchone()
    day = state["day"] if state else 1
    tick = state["tick"] if state else 0
    conn.execute(
        "INSERT INTO events (tick, day, kind, message) VALUES (?, ?, ?, ?)",
        (tick, day, kind, message),
    )


def seed_game(conn: sqlite3.Connection) -> None:
    conn.execute("DELETE FROM events")
    conn.execute("DELETE FROM deliveries")
    conn.execute("DELETE FROM orders")
    conn.execute("DELETE FROM rovers")
    conn.execute("DELETE FROM game_state")
    try:
        conn.execute(
            "DELETE FROM sqlite_sequence WHERE name IN ('rovers', 'orders', 'deliveries', 'events')"
        )
    except sqlite3.OperationalError:
        pass

    conn.execute(
        """
        INSERT INTO game_state (id, day, tick, credits, rating, status)
        VALUES (1, 1, 0, ?, ?, 'playing')
        """,
        (START_CREDITS, START_RATING),
    )

    rovers = [
        ("Luna-1", 100.0, 40.0),
        ("Luna-2", 85.0, 55.0),
        ("Atlas", 70.0, 80.0),
    ]
    for name, battery, capacity in rovers:
        conn.execute(
            """
            INSERT INTO rovers (name, battery, capacity, status, x, y, at_base)
            VALUES (?, ?, ?, 'idle', ?, ?, 1)
            """,
            (name, battery, capacity, BASE_X, BASE_Y),
        )

    # Orders: zone, weight, reward, urgency (ticks until deadline from start), risk bonus, x, y, title
    # One impossible order: weight 120 > all capacities (max 80)
    orders = [
        ("Oxygen packs", 15.0, 60, 6, 0.0, "crater_flats", 220.0, 200.0),
        ("Solar cells", 35.0, 110, 8, 0.05, "ridge", 340.0, 140.0),
        ("Med kits", 25.0, 90, 5, 0.0, "crater_flats", 180.0, 120.0),
        ("Drill cores", 50.0, 160, 10, 0.08, "ridge", 420.0, 220.0),
        ("Dark-side beacons", 45.0, 220, 12, 0.1, "dark_side", 480.0, 80.0),
        ("Habitat module", 120.0, 500, 20, 0.15, "dark_side", 520.0, 160.0),  # impossible by weight
    ]

    for title, weight, reward, urgency, risk_bonus, zone, x, y in orders:
        zone_risk = ZONES[zone]["risk"]
        conn.execute(
            """
            INSERT INTO orders (
                title, weight, reward, urgency, deadline_tick, risk, zone, x, y, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
            """,
            (
                title,
                weight,
                reward,
                urgency,
                urgency,  # deadline absolute tick from game start
                min(0.95, zone_risk + risk_bonus),
                zone,
                x,
                y,
            ),
        )

    log_event(conn, "system", "New shift started. Deliver rations before deadlines.")


def reset_and_seed() -> None:
    init_db()
    with get_conn() as conn:
        seed_game(conn)
