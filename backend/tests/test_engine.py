from __future__ import annotations

import math

import pytest

from app import game
from app.db import BASE_X, BASE_Y


def rover(**kw):
    base = {"x": BASE_X, "y": BASE_Y, "at_base": 1, "capacity": 40.0, "battery": 100.0, "status": "idle"}
    base.update(kw)
    return base


def order(**kw):
    base = {"x": 220.0, "y": 200.0, "zone": "crater_flats", "weight": 15.0, "risk": 0.05, "status": "open"}
    base.update(kw)
    return base


def test_battery_cost_round_trip_scaled_by_zone_and_weight():
    o = order()
    r = rover()
    dist = math.hypot(220 - BASE_X, 200 - BASE_Y) * 2
    expected = round(dist * 0.035 * 1.0 * (1 + 15 / 40), 1)
    assert game.battery_cost_for(r, o) == expected
    assert game.battery_cost_for(r, order(zone="dark_side")) > expected
    assert game.battery_cost_for(r, order(weight=30.0)) > expected


def test_fail_chance_counts_zone_risk_once():
    o = order(risk=0.32, zone="dark_side", weight=20.0)
    r = rover(capacity=40.0)
    assert game.fail_chance_for(o, r) == pytest.approx(0.32 + 0.15 * 0.5)


def test_fail_chance_is_capped():
    assert game.fail_chance_for(order(risk=0.95, weight=40.0), rover()) == game.FAIL_CHANCE_CAP


def test_travel_ticks_grow_with_zone():
    assert game.travel_ticks(order(zone="crater_flats")) == 2
    assert game.travel_ticks(order(zone="ridge")) == 2
    assert game.travel_ticks(order(zone="dark_side")) == 3


def test_refusal_reasons():
    assert "too heavy" in game.why_cannot_deliver(rover(capacity=80.0), order(weight=120.0))
    assert "battery" in game.why_cannot_deliver(rover(battery=1.0), order())
    assert "idle" in game.why_cannot_deliver(rover(status="en_route"), order())
    assert "not open" in game.why_cannot_deliver(rover(), order(status="delivered"))
    assert game.why_cannot_deliver(rover(), order()) is None
