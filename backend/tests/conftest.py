from __future__ import annotations

from collections.abc import Callable, Iterator

import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app


@pytest.fixture
def make_client(tmp_path, monkeypatch) -> Iterator[Callable[..., TestClient]]:
    monkeypatch.setenv("MOON_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("MOON_STATIC", str(tmp_path / "no-static"))
    clients: list[TestClient] = []

    def factory(**env: str) -> TestClient:
        for key, value in env.items():
            monkeypatch.setenv(key, value)
        client = TestClient(create_app(load_settings()))
        client.__enter__()
        clients.append(client)
        return client

    yield factory
    for client in clients:
        client.__exit__(None, None, None)


@pytest.fixture
def client(make_client) -> TestClient:
    return make_client(RATE_LIMIT_PER_MINUTE="1000", SESSION_RATE_LIMIT_PER_MINUTE="1000")


def new_session(client: TestClient) -> dict[str, str]:
    res = client.post("/api/session")
    assert res.status_code == 200, res.text
    return {"X-Session-Id": res.json()["session_id"]}


@pytest.fixture
def session(client: TestClient) -> dict[str, str]:
    return new_session(client)
