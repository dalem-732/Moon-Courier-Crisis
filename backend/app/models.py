from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from .db import MAP_MAX_X, MAP_MAX_Y, MAP_MIN_X, MAP_MIN_Y

ZoneKey = Literal["crater_flats", "ridge", "dark_side"]


class StrictIn(BaseModel):
    model_config = ConfigDict(extra="forbid")


class StartDeliveryIn(StrictIn):
    order_id: int = Field(gt=0)
    rover_id: int = Field(gt=0)


class MoveOrderIn(StrictIn):
    x: float = Field(ge=MAP_MIN_X, le=MAP_MAX_X, allow_inf_nan=False)
    y: float = Field(ge=MAP_MIN_Y, le=MAP_MAX_Y, allow_inf_nan=False)


class CreateOrderIn(StrictIn):
    title: str = Field(min_length=1, max_length=40, pattern=r"^[^\x00-\x1f\x7f]+$")
    weight: float = Field(gt=0, le=200, allow_inf_nan=False)
    reward: int = Field(gt=0, le=1000)
    urgency: int = Field(ge=1, le=40)
    zone: ZoneKey
    x: float = Field(ge=MAP_MIN_X, le=MAP_MAX_X, allow_inf_nan=False)
    y: float = Field(ge=MAP_MIN_Y, le=MAP_MAX_Y, allow_inf_nan=False)

    def clean_title(self) -> str:
        return self.title.strip()


class MessageOut(BaseModel):
    ok: bool = True
    message: str
    detail: Optional[str] = None


class SessionOut(BaseModel):
    session_id: str
