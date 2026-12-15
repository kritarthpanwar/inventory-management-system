"""Shared floor inventories: create one, join with an invite code, or leave.

A user is on at most one floor at a time. Leaving never deletes anything:
items added to the floor stay with the floor, and the resident's personal list
(items with no floor) is shown again.
"""

from __future__ import annotations

import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from models import Floor, User
from routers.auth import get_current_user
from schemas import FloorCreate, FloorJoin, FloorMember, FloorRead


router = APIRouter(prefix="/floors", tags=["floors"])

# No 0/O or 1/I/L, so codes survive being read out loud or copied off a whiteboard.
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 8


def _new_invite_code(db: Session) -> str:
    for _ in range(10):
        code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LENGTH))
        if db.scalar(select(Floor.id).where(Floor.invite_code == code)) is None:
            return code
    raise HTTPException(status_code=500, detail="Could not generate an invite code")


def _floor_read(floor: Floor) -> FloorRead:
    members = sorted(floor.members, key=lambda m: (m.name or m.email).lower())
    return FloorRead(
        id=floor.id,
        name=floor.name,
        invite_code=floor.invite_code,
        members=[FloorMember(id=m.id, name=m.name or m.email) for m in members],
    )


@router.get("/me", response_model=Optional[FloorRead])
def my_floor(current_user: User = Depends(get_current_user)) -> Optional[FloorRead]:
    """The caller's floor, or ``null`` if they only have a personal list."""

    return _floor_read(current_user.floor) if current_user.floor else None


@router.post("", response_model=FloorRead, status_code=status.HTTP_201_CREATED)
def create_floor(
    payload: FloorCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> FloorRead:
    if current_user.floor_id is not None:
        raise HTTPException(status_code=409, detail="Leave your current floor before creating a new one")
    floor = Floor(name=payload.name.strip(), invite_code=_new_invite_code(db))
    db.add(floor)
    db.flush()
    current_user.floor_id = floor.id
    db.commit()
    db.refresh(floor)
    return _floor_read(floor)


@router.post("/join", response_model=FloorRead)
def join_floor(
    payload: FloorJoin,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> FloorRead:
    code = payload.invite_code.strip().upper()
    floor = db.scalar(select(Floor).where(Floor.invite_code == code))
    if floor is None:
        raise HTTPException(status_code=404, detail="No floor with that invite code")
    if current_user.floor_id not in (None, floor.id):
        raise HTTPException(status_code=409, detail="Leave your current floor before joining another")
    current_user.floor_id = floor.id
    db.commit()
    db.refresh(floor)
    return _floor_read(floor)


@router.post("/leave", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def leave_floor(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    current_user.floor_id = None
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
