from __future__ import annotations

import pytest

from app import game
from tests.conftest import new_session


def state(client, headers):
    res = client.get("/api/state", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def order_by_title(st, title):
    return next(o for o in st["orders"] if o["title"] == title)


def rover_by_name(st, name):
    return next(r for r in st["rovers"] if r["name"] == name)


def test_health_and_security_headers(client):
    res = client.get("/health")
    assert res.json() == {"status": "ok"}
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in res.headers["content-security-policy"]
    assert res.headers["referrer-policy"] == "strict-origin-when-cross-origin"


def test_state_requires_session(client):
    assert client.get("/api/state").status_code == 401
    assert client.get("/api/state", headers={"X-Session-Id": "bad"}).status_code == 401
    unknown = {"X-Session-Id": "x" * 32}
    assert client.get("/api/state", headers=unknown).status_code == 401


def test_initial_state(client, session):
    st = state(client, session)
    assert st["status"] == "playing"
    assert st["tick"] == 0 and st["day"] == 1
    assert len(st["rovers"]) == 3
    assert len(st["orders"]) == 6
    assert st["base"] == {"x": 48.0, "y": 338.0}
    assert len(st["order_templates"]) == 6
    assert st["events"][0]["kind"] == "system"


def test_sessions_are_isolated(client):
    a = new_session(client)
    b = new_session(client)
    st_a = state(client, a)
    oxy = order_by_title(st_a, "Oxygen packs")
    luna = rover_by_name(st_a, "Luna-1")
    res = client.post("/api/deliveries", json={"order_id": oxy["id"], "rover_id": luna["id"]}, headers=a)
    assert res.status_code == 200, res.text
    client.post("/api/tick", headers=a)

    st_b = state(client, b)
    assert st_b["tick"] == 0
    assert all(o["status"] == "open" for o in st_b["orders"])

    res = client.post("/api/deliveries", json={"order_id": oxy["id"], "rover_id": luna["id"]}, headers=b)
    assert res.status_code == 400
    assert "not found" in res.json()["detail"]

    assert client.post("/api/new-game", headers=b).status_code == 200
    assert state(client, a)["tick"] == 1


def test_delivery_success_flow(client, session, monkeypatch):
    monkeypatch.setattr(game.random, "random", lambda: 0.99)
    st = state(client, session)
    oxy = order_by_title(st, "Oxygen packs")
    luna = rover_by_name(st, "Luna-1")
    est = client.get(f"/api/estimate?order_id={oxy['id']}&rover_id={luna['id']}", headers=session).json()
    assert est["possible"] is True and est["travel_ticks"] == 2

    res = client.post("/api/deliveries", json={"order_id": oxy["id"], "rover_id": luna["id"]}, headers=session)
    assert res.status_code == 200
    again = client.post("/api/deliveries", json={"order_id": oxy["id"], "rover_id": luna["id"]}, headers=session)
    assert again.status_code == 400

    client.post("/api/tick", headers=session)
    client.post("/api/tick", headers=session)
    st = state(client, session)
    assert order_by_title(st, "Oxygen packs")["status"] == "delivered"
    assert st["credits"] == 260
    luna_after = rover_by_name(st, "Luna-1")
    assert luna_after["status"] == "idle" and luna_after["at_base"] is True
    assert luna_after["battery"] == pytest.approx(100 - est["battery_cost"], abs=0.01)
    ok = next(e for e in st["events"] if e["kind"] == "delivery_ok")
    assert ok["params"]["title"] == "Oxygen packs"


def test_delivery_failure_lowers_rating(client, session, monkeypatch):
    monkeypatch.setattr(game.random, "random", lambda: 0.0)
    st = state(client, session)
    oxy = order_by_title(st, "Oxygen packs")
    luna = rover_by_name(st, "Luna-1")
    client.post("/api/deliveries", json={"order_id": oxy["id"], "rover_id": luna["id"]}, headers=session)
    client.post("/api/tick", headers=session)
    client.post("/api/tick", headers=session)
    st = state(client, session)
    assert order_by_title(st, "Oxygen packs")["status"] == "failed"
    assert st["rating"] == 85


def test_weight_and_battery_refusals(client, session):
    st = state(client, session)
    habitat = order_by_title(st, "Habitat module")
    atlas = rover_by_name(st, "Atlas")
    res = client.post("/api/deliveries", json={"order_id": habitat["id"], "rover_id": atlas["id"]}, headers=session)
    assert res.status_code == 400
    assert "too heavy" in res.json()["detail"]

    beacons = order_by_title(st, "Dark-side beacons")
    luna2 = rover_by_name(st, "Luna-2")
    est = client.get(f"/api/estimate?order_id={beacons['id']}&rover_id={luna2['id']}", headers=session).json()
    assert est["possible"] is False
    assert "battery" in est["reason"]


def test_lose_when_rating_collapses(client, session):
    for _ in range(25):
        res = client.post("/api/tick", headers=session)
        if res.json().get("detail") != "playing":
            break
    st = state(client, session)
    assert st["status"] in {"lost", "won"}
    assert st["status"] == "won" or st["rating"] == 0


def test_win_after_max_days(client, session, monkeypatch):
    from app import db

    with db.get_conn() as conn:
        conn.execute("UPDATE orders SET deadline_tick = 1000 WHERE session_id = ?", (session["X-Session-Id"],))
    status = None
    for _ in range(20):
        status = client.post("/api/tick", headers=session).json()["detail"]
    assert status == "won"
    res = client.post("/api/tick", headers=session)
    assert res.status_code == 400
    assert "Game is over" in res.json()["detail"]
    res = client.post("/api/orders", json={"title": "X", "weight": 1, "reward": 1, "urgency": 1, "zone": "ridge", "x": 100, "y": 100}, headers=session)
    assert res.status_code == 400


def test_expired_orders_lower_rating(client, session):
    for _ in range(5):
        client.post("/api/tick", headers=session)
    st = state(client, session)
    assert order_by_title(st, "Med kits")["status"] == "expired"
    assert st["rating"] == 90


VALID_ORDER = {"title": "Ice", "weight": 10, "reward": 50, "urgency": 5, "zone": "ridge", "x": 300, "y": 200}


@pytest.mark.parametrize(
    "patch",
    [
        {"title": ""},
        {"title": "x" * 41},
        {"title": "bad\nname"},
        {"weight": 0},
        {"weight": -5},
        {"weight": 500},
        {"reward": -1},
        {"reward": 100000},
        {"urgency": 0},
        {"zone": "mars"},
        {"x": 0},
        {"y": 1000},
        {"extra": 1},
    ],
)
def test_create_order_validation(client, session, patch):
    body = {**VALID_ORDER, **patch}
    res = client.post("/api/orders", json=body, headers=session)
    assert res.status_code == 422, res.text


def test_create_and_move_order(client, session):
    res = client.post("/api/orders", json=VALID_ORDER, headers=session)
    assert res.status_code == 200
    order_id = int(res.json()["detail"])
    res = client.patch(f"/api/orders/{order_id}", json={"x": 400, "y": 300}, headers=session)
    assert res.status_code == 200
    st = state(client, session)
    created = next(o for o in st["orders"] if o["id"] == order_id)
    assert (created["x"], created["y"]) == (400, 300)
    assert created["risk"] == pytest.approx(0.18)
    assert created["deadline_tick"] == 5
    assert client.patch(f"/api/orders/{order_id}", json={"x": 9999, "y": 300}, headers=session).status_code == 422
    assert client.post("/api/orders", json={**VALID_ORDER, "title": "   "}, headers=session).status_code == 422


def test_cannot_move_in_transit_order(client, session):
    st = state(client, session)
    oxy = order_by_title(st, "Oxygen packs")
    luna = rover_by_name(st, "Luna-1")
    client.post("/api/deliveries", json={"order_id": oxy["id"], "rover_id": luna["id"]}, headers=session)
    res = client.patch(f"/api/orders/{oxy['id']}", json={"x": 100, "y": 100}, headers=session)
    assert res.status_code == 400


def test_recharge(client, session):
    st = state(client, session)
    luna2 = rover_by_name(st, "Luna-2")
    res = client.post(f"/api/recharge/{luna2['id']}", headers=session)
    assert res.status_code == 200
    assert rover_by_name(state(client, session), "Luna-2")["battery"] == 100


def test_rate_limit_on_mutations(make_client):
    client = make_client(RATE_LIMIT_PER_MINUTE="3", SESSION_RATE_LIMIT_PER_MINUTE="5")
    headers = new_session(client)
    codes = [client.post("/api/recharge/1", headers=headers).status_code for _ in range(4)]
    assert codes[-1] == 429
    assert client.get("/api/state", headers=headers).status_code == 200


def test_session_creation_rate_limit(make_client):
    client = make_client(SESSION_RATE_LIMIT_PER_MINUTE="2")
    codes = [client.post("/api/session").status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_docs_disabled_in_production(make_client):
    client = make_client(APP_ENV="production", CORS_ORIGINS="https://example.com")
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404
    assert "strict-transport-security" in client.get("/health").headers


def test_docs_enabled_in_development(client):
    assert client.get("/docs").status_code == 200


def test_wildcard_cors_rejected_in_production(make_client):
    with pytest.raises(RuntimeError):
        make_client(APP_ENV="production", CORS_ORIGINS="*")


def test_unique_active_delivery_index(client, session):
    from app import db

    st = state(client, session)
    oxy = order_by_title(st, "Oxygen packs")
    luna = rover_by_name(st, "Luna-1")
    luna2 = rover_by_name(st, "Luna-2")
    client.post("/api/deliveries", json={"order_id": oxy["id"], "rover_id": luna["id"]}, headers=session)
    import sqlite3

    with pytest.raises(sqlite3.IntegrityError):
        with db.get_conn() as conn:
            conn.execute(
                "INSERT INTO deliveries (session_id, order_id, rover_id, status, ticks_remaining, battery_cost, fail_chance, started_tick) VALUES (?, ?, ?, 'en_route', 1, 1, 0, 0)",
                (session["X-Session-Id"], oxy["id"], luna2["id"]),
            )


def test_legacy_schema_is_migrated(tmp_path, monkeypatch):
    import sqlite3

    from app import db

    path = tmp_path / "legacy.db"
    monkeypatch.setenv("MOON_DB_PATH", str(path))
    conn = sqlite3.connect(path)
    conn.execute("CREATE TABLE game_state (id INTEGER PRIMARY KEY CHECK (id = 1), day INTEGER)")
    conn.commit()
    conn.close()
    db.init_db()
    conn = sqlite3.connect(path)
    cols = [r[1] for r in conn.execute("PRAGMA table_info(game_state)")]
    mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    conn.close()
    assert "session_id" in cols
    assert mode == "wal"
