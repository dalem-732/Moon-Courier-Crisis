from __future__ import annotations

import json
import math
import random
import sqlite3
from typing import Any, Optional

from .db import (
    BASE_X,
    BASE_Y,
    MAP_MAX_X,
    MAP_MAX_Y,
    MAP_MIN_X,
    MAP_MIN_Y,
    MAX_DAYS,
    ORDER_TEMPLATES,
    TICKS_PER_DAY,
    ZONES,
    distance,
    get_conn,
    log_event,
    seed_game,
    touch_session,
    zone_battery_mult,
    zone_risk,
)

BATTERY_PER_PX = 0.035
FAIL_CHANCE_CAP = 0.9
WEIGHT_RISK_FACTOR = 0.15
BROKEN_BATTERY_THRESHOLD = 15
RECHARGE_STEP = 35.0
REPAIR_BATTERY = 40.0
FAIL_RATING_PENALTY = 15
EXPIRE_RATING_PENALTY = 10
SUCCESS_RATING_BONUS = 3
MAX_ACTIVE_ORDERS = 30


class GameError(ValueError):
    pass


class SessionNotFound(LookupError):
    pass


def battery_cost_for(rover: sqlite3.Row | dict[str, Any], order: sqlite3.Row | dict[str, Any]) -> float:
    rx = float(BASE_X if rover["at_base"] else rover["x"])
    ry = float(BASE_Y if rover["at_base"] else rover["y"])
    to_order = distance(rx, ry, order["x"], order["y"])
    to_base = distance(order["x"], order["y"], BASE_X, BASE_Y)
    base = (to_order + to_base) * BATTERY_PER_PX * zone_battery_mult(order["zone"])
    weight_factor = 1.0 + (order["weight"] / rover["capacity"])
    return round(base * weight_factor, 1)


def fail_chance_for(order: sqlite3.Row | dict[str, Any], rover: sqlite3.Row | dict[str, Any]) -> float:
    weight_penalty = WEIGHT_RISK_FACTOR * (order["weight"] / rover["capacity"])
    return min(FAIL_CHANCE_CAP, order["risk"] + weight_penalty)


def travel_ticks(order: sqlite3.Row | dict[str, Any]) -> int:
    return max(1, int(math.ceil(1.5 * zone_battery_mult(order["zone"]))))


def why_cannot_deliver(rover: sqlite3.Row | dict[str, Any], order: sqlite3.Row | dict[str, Any]) -> Optional[str]:
    if order["status"] != "open":
        return "Order is not open."
    if rover["status"] != "idle":
        return f"Rover is {rover['status']}, needs to be idle."
    if order["weight"] > rover["capacity"]:
        return f"Cargo too heavy: {order['weight']:.0f} kg > capacity {rover['capacity']:.0f} kg."
    cost = battery_cost_for(rover, order)
    if cost > rover["battery"]:
        return f"Not enough battery: need {cost:.0f}%, have {rover['battery']:.0f}%."
    return None


def _state(conn: sqlite3.Connection, session_id: str) -> sqlite3.Row:
    if not touch_session(conn, session_id):
        raise SessionNotFound("Unknown session.")
    state = conn.execute(
        "SELECT * FROM game_state WHERE session_id = ?", (session_id,)
    ).fetchone()
    if not state:
        seed_game(conn, session_id)
        state = conn.execute(
            "SELECT * FROM game_state WHERE session_id = ?", (session_id,)
        ).fetchone()
    return state


def _playing_state(conn: sqlite3.Connection, session_id: str) -> sqlite3.Row:
    state = _state(conn, session_id)
    if state["status"] != "playing":
        raise GameError("Game is over. Start a new game.")
    return state


def _rover(conn: sqlite3.Connection, session_id: str, rover_id: int) -> Optional[sqlite3.Row]:
    return conn.execute(
        "SELECT * FROM rovers WHERE id = ? AND session_id = ?", (rover_id, session_id)
    ).fetchone()


def _order(conn: sqlite3.Connection, session_id: str, order_id: int) -> Optional[sqlite3.Row]:
    return conn.execute(
        "SELECT * FROM orders WHERE id = ? AND session_id = ?", (order_id, session_id)
    ).fetchone()


def start_delivery(session_id: str, order_id: int, rover_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        state = _playing_state(conn, session_id)
        rover = _rover(conn, session_id, rover_id)
        order = _order(conn, session_id, order_id)
        if not rover:
            raise GameError("Rover not found.")
        if not order:
            raise GameError("Order not found.")

        reason = why_cannot_deliver(rover, order)
        if reason:
            raise GameError(reason)

        cost = battery_cost_for(rover, order)
        chance = fail_chance_for(order, rover)
        ticks = travel_ticks(order)
        mid_x = (float(rover["x"]) + float(order["x"])) / 2.0
        mid_y = (float(rover["y"]) + float(order["y"])) / 2.0

        try:
            conn.execute(
                """
                INSERT INTO deliveries (
                    session_id, order_id, rover_id, status, ticks_remaining,
                    battery_cost, fail_chance, started_tick
                ) VALUES (?, ?, ?, 'en_route', ?, ?, ?, ?)
                """,
                (session_id, order_id, rover_id, ticks, cost, chance, state["tick"]),
            )
        except sqlite3.IntegrityError as exc:
            raise GameError("Delivery already in progress.") from exc
        conn.execute("UPDATE orders SET status = 'in_transit' WHERE id = ?", (order_id,))
        conn.execute(
            "UPDATE rovers SET status = 'en_route', at_base = 0, x = ?, y = ? WHERE id = ?",
            (mid_x, mid_y, rover_id),
        )
        log_event(
            conn,
            session_id,
            "delivery_started",
            f"{rover['name']} headed out with '{order['title']}' "
            f"(cost ~{cost:.0f}% battery, fail risk {chance * 100:.0f}%).",
            {
                "rover": rover["name"],
                "title": order["title"],
                "cost": round(cost),
                "risk": round(chance * 100),
            },
        )
        return {"message": "Delivery started.", "battery_cost": cost, "fail_chance": chance}


def recharge_rover(session_id: str, rover_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        _playing_state(conn, session_id)
        rover = _rover(conn, session_id, rover_id)
        if not rover:
            raise GameError("Rover not found.")
        if rover["status"] not in ("idle", "broken"):
            raise GameError(f"Cannot recharge while {rover['status']}.")
        if not rover["at_base"]:
            raise GameError("Rover must be at base to recharge.")

        if rover["status"] == "broken":
            conn.execute(
                "UPDATE rovers SET status = 'idle', battery = ? WHERE id = ?",
                (REPAIR_BATTERY, rover_id),
            )
            log_event(
                conn,
                session_id,
                "repair",
                f"{rover['name']} repaired and partially charged to {REPAIR_BATTERY:.0f}%.",
                {"rover": rover["name"], "battery": round(REPAIR_BATTERY)},
            )
            return {"message": f"{rover['name']} repaired and charged to {REPAIR_BATTERY:.0f}%."}

        new_bat = min(100.0, rover["battery"] + RECHARGE_STEP)
        conn.execute(
            "UPDATE rovers SET battery = ?, status = 'idle' WHERE id = ?",
            (new_bat, rover_id),
        )
        log_event(
            conn,
            session_id,
            "recharge",
            f"{rover['name']} recharged to {new_bat:.0f}%.",
            {"rover": rover["name"], "battery": round(new_bat)},
        )
        return {"message": f"{rover['name']} recharged to {new_bat:.0f}%."}


def _complete_delivery(conn: sqlite3.Connection, session_id: str, delivery: sqlite3.Row) -> None:
    rover = conn.execute("SELECT * FROM rovers WHERE id = ?", (delivery["rover_id"],)).fetchone()
    order = conn.execute("SELECT * FROM orders WHERE id = ?", (delivery["order_id"],)).fetchone()
    state = conn.execute(
        "SELECT * FROM game_state WHERE session_id = ?", (session_id,)
    ).fetchone()

    failed = random.random() < delivery["fail_chance"]
    new_battery = max(0.0, rover["battery"] - delivery["battery_cost"])

    if failed:
        conn.execute(
            "UPDATE deliveries SET status = 'failed', ticks_remaining = 0 WHERE id = ?",
            (delivery["id"],),
        )
        conn.execute("UPDATE orders SET status = 'failed' WHERE id = ?", (order["id"],))
        rover_status = "broken" if new_battery < BROKEN_BATTERY_THRESHOLD else "idle"
        conn.execute(
            "UPDATE rovers SET battery = ?, status = ?, x = ?, y = ?, at_base = 1 WHERE id = ?",
            (new_battery, rover_status, BASE_X, BASE_Y, rover["id"]),
        )
        new_rating = max(0, state["rating"] - FAIL_RATING_PENALTY)
        conn.execute(
            "UPDATE game_state SET rating = ? WHERE session_id = ?", (new_rating, session_id)
        )
        log_event(
            conn,
            session_id,
            "delivery_failed",
            f"{rover['name']} failed '{order['title']}' in {order['zone']}. "
            f"Rating {state['rating']} -> {new_rating}.",
            {
                "rover": rover["name"],
                "title": order["title"],
                "zone": order["zone"],
                "from": state["rating"],
                "to": new_rating,
            },
        )
        return

    conn.execute(
        "UPDATE deliveries SET status = 'completed', ticks_remaining = 0 WHERE id = ?",
        (delivery["id"],),
    )
    conn.execute("UPDATE orders SET status = 'delivered' WHERE id = ?", (order["id"],))
    conn.execute(
        "UPDATE rovers SET battery = ?, status = 'idle', x = ?, y = ?, at_base = 1 WHERE id = ?",
        (new_battery, BASE_X, BASE_Y, rover["id"]),
    )
    conn.execute(
        "UPDATE game_state SET credits = ?, rating = ? WHERE session_id = ?",
        (
            state["credits"] + order["reward"],
            min(100, state["rating"] + SUCCESS_RATING_BONUS),
            session_id,
        ),
    )
    log_event(
        conn,
        session_id,
        "delivery_ok",
        f"{rover['name']} delivered '{order['title']}' (+{order['reward']} credits). "
        f"Battery now {new_battery:.0f}%.",
        {
            "rover": rover["name"],
            "title": order["title"],
            "reward": order["reward"],
            "battery": round(new_battery),
        },
    )


def _expire_orders(conn: sqlite3.Connection, session_id: str) -> None:
    state = conn.execute(
        "SELECT * FROM game_state WHERE session_id = ?", (session_id,)
    ).fetchone()
    expired = conn.execute(
        "SELECT * FROM orders WHERE session_id = ? AND status = 'open' AND deadline_tick <= ?",
        (session_id, state["tick"]),
    ).fetchall()
    rating = state["rating"]
    for order in expired:
        conn.execute("UPDATE orders SET status = 'expired' WHERE id = ?", (order["id"],))
        rating = max(0, rating - EXPIRE_RATING_PENALTY)
        conn.execute(
            "UPDATE game_state SET rating = ? WHERE session_id = ?", (rating, session_id)
        )
        log_event(
            conn,
            session_id,
            "order_expired",
            f"Order '{order['title']}' expired. Rating dropped to {rating}.",
            {"title": order["title"], "rating": rating},
        )


def _check_end(conn: sqlite3.Connection, session_id: str) -> None:
    state = conn.execute(
        "SELECT * FROM game_state WHERE session_id = ?", (session_id,)
    ).fetchone()
    if state["rating"] <= 0:
        conn.execute("UPDATE game_state SET status = 'lost' WHERE session_id = ?", (session_id,))
        log_event(conn, session_id, "game_over", "Base rating collapsed. Mission failed.")
        return
    if state["day"] > MAX_DAYS or state["tick"] >= MAX_DAYS * TICKS_PER_DAY:
        conn.execute("UPDATE game_state SET status = 'won' WHERE session_id = ?", (session_id,))
        log_event(
            conn,
            session_id,
            "victory",
            f"Survived {MAX_DAYS} days with {state['credits']} credits!",
            {"days": MAX_DAYS, "credits": state["credits"]},
        )


def tick(session_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        state = _playing_state(conn, session_id)
        new_tick = state["tick"] + 1
        new_day = min(new_tick // TICKS_PER_DAY + 1, MAX_DAYS + 1)
        conn.execute(
            "UPDATE game_state SET tick = ?, day = ? WHERE session_id = ?",
            (new_tick, new_day, session_id),
        )

        active = conn.execute(
            "SELECT * FROM deliveries WHERE session_id = ? AND status = 'en_route'",
            (session_id,),
        ).fetchall()
        for delivery in active:
            remaining = delivery["ticks_remaining"] - 1
            if remaining <= 0:
                _complete_delivery(conn, session_id, delivery)
            else:
                conn.execute(
                    "UPDATE deliveries SET ticks_remaining = ? WHERE id = ?",
                    (remaining, delivery["id"]),
                )

        _expire_orders(conn, session_id)
        _check_end(conn, session_id)

        state = conn.execute(
            "SELECT * FROM game_state WHERE session_id = ?", (session_id,)
        ).fetchone()
        log_event(
            conn,
            session_id,
            "tick",
            f"Tick {new_tick} (day {state['day']}).",
            {"tick": new_tick, "day": state["day"]},
        )
        return {
            "message": f"Advanced to tick {new_tick}, day {state['day']}.",
            "status": state["status"],
        }


def get_full_state(session_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        state = _state(conn, session_id)
        rovers = [
            {**dict(r), "at_base": bool(r["at_base"])}
            for r in conn.execute(
                "SELECT id, name, battery, capacity, status, x, y, at_base FROM rovers "
                "WHERE session_id = ? ORDER BY id",
                (session_id,),
            ).fetchall()
        ]
        orders = [
            dict(o)
            for o in conn.execute(
                "SELECT id, title, weight, reward, urgency, deadline_tick, risk, zone, x, y, status "
                "FROM orders WHERE session_id = ? ORDER BY id",
                (session_id,),
            ).fetchall()
        ]
        deliveries = [
            dict(d)
            for d in conn.execute(
                "SELECT id, order_id, rover_id, status, ticks_remaining, battery_cost, "
                "fail_chance, started_tick FROM deliveries "
                "WHERE session_id = ? AND status = 'en_route' ORDER BY id",
                (session_id,),
            ).fetchall()
        ]
        events = [
            {
                "id": e["id"],
                "tick": e["tick"],
                "day": e["day"],
                "kind": e["kind"],
                "message": e["message"],
                "params": json.loads(e["params"] or "{}"),
            }
            for e in conn.execute(
                "SELECT id, tick, day, kind, message, params FROM events "
                "WHERE session_id = ? ORDER BY id DESC LIMIT 30",
                (session_id,),
            ).fetchall()
        ]

        return {
            "day": state["day"],
            "tick": state["tick"],
            "credits": state["credits"],
            "rating": state["rating"],
            "status": state["status"],
            "max_days": MAX_DAYS,
            "ticks_per_day": TICKS_PER_DAY,
            "base": {"x": BASE_X, "y": BASE_Y},
            "map": {
                "min_x": MAP_MIN_X,
                "max_x": MAP_MAX_X,
                "min_y": MAP_MIN_Y,
                "max_y": MAP_MAX_Y,
            },
            "order_templates": ORDER_TEMPLATES,
            "rovers": rovers,
            "orders": orders,
            "deliveries": deliveries,
            "events": events,
            "zones": {
                k: {"battery_mult": v["battery_mult"], "risk": v["risk"], "label": v["label"]}
                for k, v in ZONES.items()
            },
        }


def new_game(session_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        _state(conn, session_id)
        seed_game(conn, session_id)
    return {"message": "New game started."}


def move_order(session_id: str, order_id: int, x: float, y: float) -> dict[str, Any]:
    with get_conn() as conn:
        _playing_state(conn, session_id)
        order = _order(conn, session_id, order_id)
        if not order:
            raise GameError("Order not found.")
        if order["status"] != "open":
            raise GameError("Only open orders can be moved.")
        conn.execute("UPDATE orders SET x = ?, y = ? WHERE id = ?", (x, y, order_id))
        return {
            "message": f"Moved '{order['title']}' to ({x:.0f}, {y:.0f}).",
            "x": x,
            "y": y,
        }


def create_order(
    session_id: str,
    title: str,
    weight: float,
    reward: int,
    urgency: int,
    zone: str,
    x: float,
    y: float,
) -> dict[str, Any]:
    if zone not in ZONES:
        raise GameError(f"Unknown zone: {zone}")
    with get_conn() as conn:
        state = _playing_state(conn, session_id)
        open_count = conn.execute(
            "SELECT COUNT(*) FROM orders WHERE session_id = ? AND status IN ('open', 'in_transit')",
            (session_id,),
        ).fetchone()[0]
        if open_count >= MAX_ACTIVE_ORDERS:
            raise GameError(f"Too many active orders (max {MAX_ACTIVE_ORDERS}).")
        cur = conn.execute(
            """
            INSERT INTO orders (
                session_id, title, weight, reward, urgency, deadline_tick, risk, zone, x, y, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
            """,
            (
                session_id,
                title,
                weight,
                reward,
                urgency,
                int(state["tick"]) + urgency,
                min(0.95, zone_risk(zone)),
                zone,
                x,
                y,
            ),
        )
        return {"message": f"Created order '{title}'.", "id": cur.lastrowid}


def estimate_for(session_id: str, order_id: int, rover_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        _state(conn, session_id)
        rover = _rover(conn, session_id, rover_id)
        order = _order(conn, session_id, order_id)
        if not rover or not order:
            raise GameError("Rover or order not found.")
        reason = why_cannot_deliver(rover, order)
        cost = battery_cost_for(rover, order) if order["weight"] <= rover["capacity"] else None
        chance = fail_chance_for(order, rover) if cost is not None else None
        return {
            "possible": reason is None,
            "reason": reason,
            "battery_cost": cost,
            "fail_chance": chance,
            "travel_ticks": travel_ticks(order) if reason is None else None,
        }
