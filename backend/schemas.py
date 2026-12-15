"""Pydantic schemas for request validation and response serialization."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class ItemStatus(str, Enum):
    PACKED = "packed"
    UNPACKED = "unpacked"


class ItemBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    category: str = Field(..., min_length=1, max_length=60)
    quantity: int = Field(default=1, ge=0)
    location: str = Field(default="", max_length=120)
    status: ItemStatus = ItemStatus.UNPACKED
    notes: str = Field(default="")


class ItemCreate(ItemBase):
    """Payload for ``POST /items``.

    Creating an item whose name is already on the list returns 409 with the
    existing item, so nobody buys a second one by accident. Send
    ``allow_duplicate: true`` to add it anyway (e.g. two people each need one).
    """

    allow_duplicate: bool = False


class ItemUpdate(BaseModel):
    """Partial update payload for ``PUT /items/{id}``.

    All fields are optional so the client can send only what changed.
    """

    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    category: Optional[str] = Field(default=None, min_length=1, max_length=60)
    quantity: Optional[int] = Field(default=None, ge=0)
    location: Optional[str] = Field(default=None, max_length=120)
    status: Optional[ItemStatus] = None
    notes: Optional[str] = None
    # The version the client last saw. If someone else saved in between, the
    # write is rejected with 409 instead of overwriting their change.
    version: Optional[int] = Field(default=None, ge=1)


class ItemRead(ItemBase):
    id: int
    version: int
    floor_id: Optional[int] = None
    added_by: str = ""
    updated_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# --- Floors ------------------------------------------------------------------

class FloorCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)


class FloorJoin(BaseModel):
    invite_code: str = Field(..., min_length=4, max_length=16)


class FloorMember(BaseModel):
    id: int
    name: str


class FloorRead(BaseModel):
    id: int
    name: str
    invite_code: str
    members: list[FloorMember]
