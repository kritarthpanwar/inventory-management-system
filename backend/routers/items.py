"""CRUD routes for inventory items.

Every route requires a valid session JWT; items are strictly scoped to the
currently signed-in user (no cross-account access is possible).
"""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from models import Item, User
from routers.auth import get_current_user
from schemas import ItemCreate, ItemRead, ItemStatus, ItemUpdate


router = APIRouter(prefix="/items", tags=["items"])


def _get_owned_item_or_404(db: Session, item_id: int, user: User) -> Item:
    """Return ``item_id`` only if it belongs to ``user``, else 404.

    We deliberately return the same 404 whether the item doesn't exist or is
    owned by someone else, so callers can't enumerate other users' item ids.
    """
    item = db.scalar(select(Item).where(Item.id == item_id, Item.user_id == user.id))
    if item is None:
        raise HTTPException(status_code=404, detail=f"Item {item_id} not found")
    return item


@router.get("", response_model=List[ItemRead])
def list_items(
    category: Optional[str] = Query(default=None, description="Filter by category (case-insensitive)"),
    status_filter: Optional[ItemStatus] = Query(default=None, alias="status", description="Filter by status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[Item]:
    stmt = select(Item).where(Item.user_id == current_user.id).order_by(Item.created_at.desc())
    if category:
        # Case-insensitive match so "Books" and "books" behave the same.
        stmt = stmt.where(Item.category.ilike(category))
    if status_filter is not None:
        stmt = stmt.where(Item.status == status_filter.value)
    return list(db.scalars(stmt).all())


@router.post("", response_model=ItemRead, status_code=status.HTTP_201_CREATED)
def create_item(
    payload: ItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Item:
    item = Item(
        user_id=current_user.id,
        name=payload.name,
        category=payload.category,
        quantity=payload.quantity,
        location=payload.location,
        status=payload.status.value,
        notes=payload.notes,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.put("/{item_id}", response_model=ItemRead)
def update_item(
    item_id: int,
    payload: ItemUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Item:
    item = _get_owned_item_or_404(db, item_id, current_user)

    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] is not None:
        # Enum -> string for storage.
        data["status"] = ItemStatus(data["status"]).value

    for field, value in data.items():
        setattr(item, field, value)

    db.commit()
    db.refresh(item)
    return item


@router.delete(
    "/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def delete_item(
    item_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    item = _get_owned_item_or_404(db, item_id, current_user)
    db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
