"""Pydantic schemas for request validation and response serialization."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class ItemStatus(str, Enum):
    PACKED = "packed"
    UNPACKED = "unpacked"
    IN_TRANSIT = "in-transit"


class ItemBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    category: str = Field(..., min_length=1, max_length=60)
    quantity: int = Field(default=1, ge=0)
    location: str = Field(default="", max_length=120)
    status: ItemStatus = ItemStatus.UNPACKED
    notes: str = Field(default="")


class ItemCreate(ItemBase):
    """Payload for ``POST /items``."""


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


class ItemRead(ItemBase):
    id: int
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
