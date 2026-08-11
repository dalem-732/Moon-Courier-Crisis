from __future__ import annotations

from typing import Optional

from pydantic import BaseModel


class RoverOut(BaseModel):
    id: int
    name: str
    battery: float
    capacity: float
    status: str
    x: float
    y: float
    at_base: bool


class OrderOut(BaseModel):
    id: int
    title: str
    weight: float
    reward: int
    urgency: int
    deadline_tick: int
    risk: float
    zone: str
    x: float
    y: float
    status: str


class DeliveryOut(BaseModel):
    id: int
    order_id: int
    rover_id: int
    status: str
    ticks_remaining: int
    battery_cost: float
    fail_chance: float
    started_tick: int


class EventOut(BaseModel):
    id: int
    tick: int
    day: int
    kind: str
    message: str


class GameStateOut(BaseModel):
    day: int
    tick: int
    credits: int
    rating: int
    status: str
    max_days: int
    ticks_per_day: int
    rovers: list[RoverOut]
    orders: list[OrderOut]
    deliveries: list[DeliveryOut]
    events: list[EventOut]
    zones: dict


class StartDeliveryIn(BaseModel):
    order_id: int
    rover_id: int


class MoveOrderIn(BaseModel):
    x: float
    y: float


class CreateOrderIn(BaseModel):
    title: str
    weight: float
    reward: int
    urgency: int
    zone: str
    x: float
    y: float


class MessageOut(BaseModel):
    ok: bool = True
    message: str
    detail: Optional[str] = None


class ErrorOut(BaseModel):
    detail: str
