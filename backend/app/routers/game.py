from __future__ import annotations

from fastapi import APIRouter, HTTPException

from .. import game as engine
from ..models import CreateOrderIn, MessageOut, MoveOrderIn, StartDeliveryIn

router = APIRouter(prefix="/api")


@router.get("/state")
def get_state():
    return engine.get_full_state()


@router.post("/deliveries", response_model=MessageOut)
def start_delivery(body: StartDeliveryIn):
    try:
        result = engine.start_delivery(body.order_id, body.rover_id)
        return MessageOut(ok=True, message=result["message"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/tick", response_model=MessageOut)
def advance_tick():
    try:
        result = engine.tick()
        return MessageOut(ok=True, message=result["message"], detail=result.get("status"))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/recharge/{rover_id}", response_model=MessageOut)
def recharge(rover_id: int):
    try:
        result = engine.recharge_rover(rover_id)
        return MessageOut(ok=True, message=result["message"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/new-game", response_model=MessageOut)
def new_game():
    result = engine.new_game()
    return MessageOut(ok=True, message=result["message"])


@router.patch("/orders/{order_id}", response_model=MessageOut)
def move_order(order_id: int, body: MoveOrderIn):
    try:
        result = engine.move_order(order_id, body.x, body.y)
        return MessageOut(ok=True, message=result["message"], detail=f"{result['x']},{result['y']}")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/orders", response_model=MessageOut)
def create_order(body: CreateOrderIn):
    try:
        result = engine.create_order(
            body.title,
            body.weight,
            body.reward,
            body.urgency,
            body.zone,
            body.x,
            body.y,
        )
        return MessageOut(ok=True, message=result["message"], detail=str(result["id"]))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/estimate")
def estimate(order_id: int, rover_id: int):
    try:
        return engine.estimate_for(order_id, rover_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
