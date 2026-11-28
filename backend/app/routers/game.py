from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request

from .. import db
from .. import game as engine
from ..models import CreateOrderIn, MessageOut, MoveOrderIn, SessionOut, StartDeliveryIn

router = APIRouter(prefix="/api")

SESSION_RE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def session_id_header(x_session_id: str | None = Header(default=None)) -> str:
    if not x_session_id or not SESSION_RE.fullmatch(x_session_id):
        raise HTTPException(status_code=401, detail="Missing or invalid session.")
    return x_session_id


def rate_limited(request: Request, session_id: str = Depends(session_id_header)) -> str:
    limiter = request.app.state.rate_limiter
    if not limiter.hit(f"ip:{client_ip(request)}") or not limiter.hit(f"s:{session_id}"):
        raise HTTPException(status_code=429, detail="Too many requests. Slow down.")
    return session_id


def _call(fn: Any, *args: Any) -> Any:
    try:
        return fn(*args)
    except engine.SessionNotFound as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except engine.GameError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/session", response_model=SessionOut)
def create_session(request: Request) -> SessionOut:
    if not request.app.state.session_limiter.hit(f"ip:{client_ip(request)}"):
        raise HTTPException(status_code=429, detail="Too many new sessions. Try again later.")
    with db.get_conn() as conn:
        session_id = db.create_session(conn)
    return SessionOut(session_id=session_id)


@router.get("/state")
def get_state(session_id: str = Depends(session_id_header)) -> dict[str, Any]:
    return _call(engine.get_full_state, session_id)


@router.post("/deliveries", response_model=MessageOut)
def start_delivery(body: StartDeliveryIn, session_id: str = Depends(rate_limited)) -> MessageOut:
    result = _call(engine.start_delivery, session_id, body.order_id, body.rover_id)
    return MessageOut(message=result["message"])


@router.post("/tick", response_model=MessageOut)
def advance_tick(session_id: str = Depends(rate_limited)) -> MessageOut:
    result = _call(engine.tick, session_id)
    return MessageOut(message=result["message"], detail=result["status"])


@router.post("/recharge/{rover_id}", response_model=MessageOut)
def recharge(rover_id: int, session_id: str = Depends(rate_limited)) -> MessageOut:
    result = _call(engine.recharge_rover, session_id, rover_id)
    return MessageOut(message=result["message"])


@router.post("/new-game", response_model=MessageOut)
def new_game(session_id: str = Depends(rate_limited)) -> MessageOut:
    result = _call(engine.new_game, session_id)
    return MessageOut(message=result["message"])


@router.patch("/orders/{order_id}", response_model=MessageOut)
def move_order(order_id: int, body: MoveOrderIn, session_id: str = Depends(rate_limited)) -> MessageOut:
    result = _call(engine.move_order, session_id, order_id, body.x, body.y)
    return MessageOut(message=result["message"], detail=f"{result['x']},{result['y']}")


@router.post("/orders", response_model=MessageOut)
def create_order(body: CreateOrderIn, session_id: str = Depends(rate_limited)) -> MessageOut:
    title = body.clean_title()
    if not title:
        raise HTTPException(status_code=422, detail="Title is required.")
    result = _call(
        engine.create_order,
        session_id,
        title,
        body.weight,
        body.reward,
        body.urgency,
        body.zone,
        body.x,
        body.y,
    )
    return MessageOut(message=result["message"], detail=str(result["id"]))


@router.get("/estimate")
def estimate(
    order_id: int = Query(gt=0),
    rover_id: int = Query(gt=0),
    session_id: str = Depends(session_id_header),
) -> dict[str, Any]:
    return _call(engine.estimate_for, session_id, order_id, rover_id)
