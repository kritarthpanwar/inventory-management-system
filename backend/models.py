"""SQLAlchemy ORM models for the inventory app.

Residents either keep a personal list (``floor_id`` is NULL) or join a shared
**floor** inventory with an invite code. Everyone on a floor sees and edits the
same items, which is what stops two people buying the same thing.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


class Floor(Base):
    """A shared inventory (one dorm floor, suite, or house)."""

    __tablename__ = "floors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    invite_code: Mapped[str] = mapped_column(String(16), nullable=False, unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    members: Mapped[list["User"]] = relationship(back_populates="floor")


class User(Base):
    """A signed-in user (currently always created via Google Sign-In)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(254), nullable=False, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    floor_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("floors.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    floor: Mapped[Optional[Floor]] = relationship(back_populates="members")


class Item(Base):
    """A physical item, either on a shared floor list or a personal one."""

    __tablename__ = "items"
    __table_args__ = (Index("ix_items_floor_category", "floor_id", "category"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    # The resident who added the item.
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # NULL = personal item. Set = shared with everyone on that floor.
    floor_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("floors.id", ondelete="CASCADE"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    location: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    # status is a free-form string validated by the Pydantic schema layer
    # (packed / unpacked), kept flexible at the DB level.
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="unpacked", index=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")

    # Optimistic concurrency: every write bumps this, and a write that names a
    # stale version is rejected instead of silently overwriting someone else.
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    updated_by_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    added_by: Mapped[User] = relationship(foreign_keys=[user_id], lazy="joined")
    updated_by: Mapped[Optional[User]] = relationship(foreign_keys=[updated_by_id], lazy="joined")
