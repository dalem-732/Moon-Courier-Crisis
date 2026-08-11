from __future__ import annotations

import math
import random
import sqlite3
from typing import Any, Optional

from .db import (
    BASE_X,
    BASE_Y,
    MAX_DAYS,
    TICKS_PER_DAY,
    ZONES,
    distance,
    get_conn,
    log_event,
    reset_and_seed,
    row_to_dict,
)


def battery_cost_for(rover: sqlite3.Row, order: sqlite3.Row) -> float:
    """Round-trip from current position to order and back to base, scaled by zone and weight."""
    zone = ZONES[order["zone"]]
    # Display parks idle rovers at BASE; cost must use the same origin when at_base
    rx = float(BASE_X if rover["at_base"] else rover["x"])
    ry = float(BASE_Y if rover["at_base"] else rover["y"])
    to_order = distance(rx, ry, order["x"], order["y"])
    to_base = distance(order["x"], order["y"], BASE_X, BASE_Y)
    # ~0.035 % battery per map pixel of path (tuned so map-wide trips stay ≤ ~100%)
    base = (to_order + to_base) * 0.035 * zone["battery_mult"]
    weight_factor = 1.0 + (order["weight"] / rover["capacity"])
    return round(base * weight_factor, 1)


def fail_chance_for(order: sqlite3.Row, rover: sqlite3.Row) -> float:
    zone = ZONES[order["zone"]]
    weight_penalty = 0.15 * (order["weight"] / rover["capacity"])
    return min(0.9, order["risk"] + zone["risk"] * 0.25 + weight_penalty)


def travel_ticks(order: sqlite3.Row) -> int:
    zone_mult = ZONES[order["zone"]]["battery_mult"]
    # Darker/slower zones take more ticks
    return max(1, int(math.ceil(1.5 * zone_mult)))


def why_cannot_deliver(rover: sqlite3.Row, order: sqlite3.Row) -> Optional[str]:
    if order["status"] != "open":
        return "Order is not open."
    if rover["status"] != "idle":
        return f"Rover is {rover['status']}, needs to be idle."
    if order["weight"] > rover["capacity"]:
        return (
            f"Cargo too heavy: {order['weight']:.0f} kg > capacity {rover['capacity']:.0f} kg."
        )
    cost = battery_cost_for(rover, order)
    if cost > rover["battery"]:
        return f"Not enough battery: need {cost:.0f}%, have {rover['battery']:.0f}%."
    return None


def start_delivery(order_id: int, rover_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
        if not state or state["status"] != "playing":
            raise ValueError("Game is over. Start a new game.")

        rover = conn.execute("SELECT * FROM rovers WHERE id = ?", (rover_id,)).fetchone()
        order = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not rover:
            raise ValueError("Rover not found.")
        if not order:
            raise ValueError("Order not found.")

        reason = why_cannot_deliver(rover, order)
        if reason:
            raise ValueError(reason)

        cost = battery_cost_for(rover, order)
        chance = fail_chance_for(order, rover)
        ticks = travel_ticks(order)

        # Park rover halfway along the route so it doesn't sit on the order pin
        mid_x = (float(rover["x"]) + float(order["x"])) / 2.0
        mid_y = (float(rover["y"]) + float(order["y"])) / 2.0

        conn.execute(
            """
            INSERT INTO deliveries (
                order_id, rover_id, status, ticks_remaining, battery_cost, fail_chance, started_tick
            ) VALUES (?, ?, 'en_route', ?, ?, ?, ?)
            """,
            (order_id, rover_id, ticks, cost, chance, state["tick"]),
        )
        conn.execute(
            "UPDATE orders SET status = 'in_transit' WHERE id = ?",
            (order_id,),
        )
        conn.execute(
            """
            UPDATE rovers SET status = 'en_route', at_base = 0, x = ?, y = ?
            WHERE id = ?
            """,
            (mid_x, mid_y, rover_id),
        )
        log_event(
            conn,
            "delivery_started",
            f"{rover['name']} headed out with '{order['title']}' "
            f"(cost ~{cost:.0f}% battery, fail risk {chance * 100:.0f}%).",
        )
        return {"ok": True, "message": "Delivery started.", "battery_cost": cost, "fail_chance": chance}


def recharge_rover(rover_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
        if not state or state["status"] != "playing":
            raise ValueError("Game is over. Start a new game.")

        rover = conn.execute("SELECT * FROM rovers WHERE id = ?", (rover_id,)).fetchone()
        if not rover:
            raise ValueError("Rover not found.")
        if rover["status"] not in ("idle", "broken"):
            raise ValueError(f"Cannot recharge while {rover['status']}.")
        if not rover["at_base"]:
            raise ValueError("Rover must be at base to recharge.")

        if rover["status"] == "broken":
            conn.execute(
                "UPDATE rovers SET status = 'idle', battery = 40 WHERE id = ?",
                (rover_id,),
            )
            log_event(conn, "repair", f"{rover['name']} repaired and partially charged to 40%.")
            return {"ok": True, "message": f"{rover['name']} repaired and charged to 40%."}

        new_bat = min(100.0, rover["battery"] + 35.0)
        conn.execute(
            "UPDATE rovers SET battery = ?, status = 'idle' WHERE id = ?",
            (new_bat, rover_id),
        )
        log_event(conn, "recharge", f"{rover['name']} recharged to {new_bat:.0f}%.")
        return {"ok": True, "message": f"{rover['name']} recharged to {new_bat:.0f}%."}


def _complete_delivery(conn: sqlite3.Connection, delivery: sqlite3.Row) -> None:
    rover = conn.execute("SELECT * FROM rovers WHERE id = ?", (delivery["rover_id"],)).fetchone()
    order = conn.execute("SELECT * FROM orders WHERE id = ?", (delivery["order_id"],)).fetchone()
    state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()

    failed = random.random() < delivery["fail_chance"]
    new_battery = max(0.0, rover["battery"] - delivery["battery_cost"])

    if failed:
        conn.execute(
            "UPDATE deliveries SET status = 'failed', ticks_remaining = 0 WHERE id = ?",
            (delivery["id"],),
        )
        conn.execute("UPDATE orders SET status = 'failed' WHERE id = ?", (order["id"],))
        rover_status = "broken" if new_battery < 15 else "idle"
        conn.execute(
            """
            UPDATE rovers SET battery = ?, status = ?, x = ?, y = ?, at_base = 1
            WHERE id = ?
            """,
            (new_battery, rover_status, BASE_X, BASE_Y, rover["id"]),
        )
        new_rating = max(0, state["rating"] - 15)
        conn.execute("UPDATE game_state SET rating = ? WHERE id = 1", (new_rating,))
        log_event(
            conn,
            "delivery_failed",
            f"{rover['name']} failed '{order['title']}' in {order['zone']}. "
            f"Rating {state['rating']} → {new_rating}.",
        )
    else:
        conn.execute(
            "UPDATE deliveries SET status = 'completed', ticks_remaining = 0 WHERE id = ?",
            (delivery["id"],),
        )
        conn.execute("UPDATE orders SET status = 'delivered' WHERE id = ?", (order["id"],))
        conn.execute(
            """
            UPDATE rovers SET battery = ?, status = 'idle', x = ?, y = ?, at_base = 1
            WHERE id = ?
            """,
            (new_battery, BASE_X, BASE_Y, rover["id"]),
        )
        new_credits = state["credits"] + order["reward"]
        new_rating = min(100, state["rating"] + 3)
        conn.execute(
            "UPDATE game_state SET credits = ?, rating = ? WHERE id = 1",
            (new_credits, new_rating),
        )
        log_event(
            conn,
            "delivery_ok",
            f"{rover['name']} delivered '{order['title']}' (+{order['reward']} credits). "
            f"Battery now {new_battery:.0f}%.",
        )


def _expire_orders(conn: sqlite3.Connection) -> None:
    state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
    expired = conn.execute(
        """
        SELECT * FROM orders
        WHERE status = 'open' AND deadline_tick <= ?
        """,
        (state["tick"],),
    ).fetchall()
    for order in expired:
        conn.execute("UPDATE orders SET status = 'expired' WHERE id = ?", (order["id"],))
        new_rating = max(0, state["rating"] - 10)
        conn.execute("UPDATE game_state SET rating = ? WHERE id = 1", (new_rating,))
        state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
        log_event(
            conn,
            "order_expired",
            f"Order '{order['title']}' expired. Rating dropped to {new_rating}.",
        )


def _check_end(conn: sqlite3.Connection) -> None:
    state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
    if state["rating"] <= 0:
        conn.execute("UPDATE game_state SET status = 'lost' WHERE id = 1")
        log_event(conn, "game_over", "Base rating collapsed. Mission failed.")
        return
    if state["day"] > MAX_DAYS:
        conn.execute("UPDATE game_state SET status = 'won' WHERE id = 1")
        log_event(
            conn,
            "victory",
            f"Survived {MAX_DAYS} days with {state['credits']} credits!",
        )
        return
    # Win at end of day MAX_DAYS after last tick of that day
    if state["day"] == MAX_DAYS and state["tick"] >= MAX_DAYS * TICKS_PER_DAY:
        conn.execute("UPDATE game_state SET status = 'won' WHERE id = 1")
        log_event(
            conn,
            "victory",
            f"Survived {MAX_DAYS} days with {state['credits']} credits!",
        )


def tick() -> dict[str, Any]:
    with get_conn() as conn:
        state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
        if not state:
            raise ValueError("No game. Call new-game first.")
        if state["status"] != "playing":
            raise ValueError("Game is over. Start a new game.")

        new_tick = state["tick"] + 1
        new_day = (new_tick // TICKS_PER_DAY) + 1
        conn.execute(
            "UPDATE game_state SET tick = ?, day = ? WHERE id = 1",
            (new_tick, min(new_day, MAX_DAYS + 1)),
        )

        active = conn.execute(
            "SELECT * FROM deliveries WHERE status = 'en_route'"
        ).fetchall()
        for delivery in active:
            remaining = delivery["ticks_remaining"] - 1
            if remaining <= 0:
                _complete_delivery(conn, delivery)
            else:
                conn.execute(
                    "UPDATE deliveries SET ticks_remaining = ? WHERE id = ?",
                    (remaining, delivery["id"]),
                )

        _expire_orders(conn)
        _check_end(conn)

        state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
        log_event(conn, "tick", f"Tick {new_tick} (day {state['day']}).")
        return {
            "ok": True,
            "message": f"Advanced to tick {new_tick}, day {state['day']}.",
            "status": state["status"],
        }


def get_full_state() -> dict[str, Any]:
    with get_conn() as conn:
        state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()
        if not state:
            seed_in_place(conn)
            state = conn.execute("SELECT * FROM game_state WHERE id = 1").fetchone()

        rovers = [
            {**dict(r), "at_base": bool(r["at_base"])}
            for r in conn.execute("SELECT * FROM rovers ORDER BY id").fetchall()
        ]
        orders = [dict(o) for o in conn.execute("SELECT * FROM orders ORDER BY id").fetchall()]
        deliveries = [
            dict(d)
            for d in conn.execute(
                "SELECT * FROM deliveries WHERE status = 'en_route' ORDER BY id"
            ).fetchall()
        ]
        events = [
            dict(e)
            for e in conn.execute(
                "SELECT id, tick, day, kind, message FROM events ORDER BY id DESC LIMIT 30"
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
            "rovers": rovers,
            "orders": orders,
            "deliveries": deliveries,
            "events": events,
            "zones": {
                k: {"battery_mult": v["battery_mult"], "risk": v["risk"], "label": v["label"]}
                for k, v in ZONES.items()
            },
        }


def seed_in_place(conn: sqlite3.Connection) -> None:
    from .db import SCHEMA, seed_game

    conn.executescript(SCHEMA)
    seed_game(conn)


def new_game() -> dict[str, Any]:
    reset_and_seed()
    return {"ok": True, "message": "New game started."}


def move_order(order_id: int, x: float, y: float) -> dict[str, Any]:
    x = max(16.0, min(624.0, float(x)))
    y = max(24.0, min(390.0, float(y)))
    with get_conn() as conn:
        order = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            raise ValueError("Order not found.")
        if order["status"] not in ("open", "in_transit"):
            raise ValueError("Only open or in-transit orders can be moved.")
        conn.execute("UPDATE orders SET x = ?, y = ? WHERE id = ?", (x, y, order_id))
        return {"ok": True, "message": f"Moved '{order['title']}' to ({x:.0f}, {y:.0f}).", "x": x, "y": y}


def create_order(
    title: str,
    weight: float,
    reward: int,
    urgency: int,
    zone: str,
    x: float,
    y: float,
) -> dict[str, Any]:
    if zone not in ZONES:
        raise ValueError(f"Unknown zone: {zone}")
    title = title.strip()
    if not title:
        raise ValueError("Title is required.")
    weight = float(weight)
    reward = int(reward)
    urgency = max(1, int(urgency))
    x = max(16.0, min(624.0, float(x)))
    y = max(24.0, min(390.0, float(y)))
    with get_conn() as conn:
        state = conn.execute("SELECT tick FROM game_state WHERE id = 1").fetchone()
        if not state:
            raise ValueError("Game not initialized.")
        tick = int(state["tick"])
        zone_risk = float(ZONES[zone]["risk"])
        cur = conn.execute(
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
                tick + urgency,
                min(0.95, zone_risk),
                zone,
                x,
                y,
            ),
        )
        return {
            "ok": True,
            "message": f"Created order '{title}'.",
            "id": cur.lastrowid,
        }


def estimate_for(order_id: int, rover_id: int) -> dict[str, Any]:
    with get_conn() as conn:
        rover = conn.execute("SELECT * FROM rovers WHERE id = ?", (rover_id,)).fetchone()
        order = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not rover or not order:
            raise ValueError("Rover or order not found.")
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
