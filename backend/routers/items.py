"""CRUD routes for inventory items."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from models import Item
from schemas import ItemCreate, ItemRead, ItemStatus, ItemUpdate


router = APIRouter(prefix="/items", tags=["items"])


@router.get("", response_model=List[ItemRead])
def list_items(
    category: Optional[str] = Query(default=None, description="Filter by category (case-insensitive)"),
    status_filter: Optional[ItemStatus] = Query(default=None, alias="status", description="Filter by status"),
    db: Session = Depends(get_db),
) -> List[Item]:
    stmt = select(Item).order_by(Item.created_at.desc())
    if category:
        # Case-insensitive match so "Books" and "books" behave the same.
        stmt = stmt.where(Item.category.ilike(category))
    if status_filter is not None:
        stmt = stmt.where(Item.status == status_filter.value)
    return list(db.scalars(stmt).all())


@router.post("", response_model=ItemRead, status_code=status.HTTP_201_CREATED)
def create_item(payload: ItemCreate, db: Session = Depends(get_db)) -> Item:
    item = Item(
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
def update_item(item_id: int, payload: ItemUpdate, db: Session = Depends(get_db)) -> Item:
    item = db.get(Item, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Item {item_id} not found")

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
def delete_item(item_id: int, db: Session = Depends(get_db)) -> Response:
    item = db.get(Item, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Item {item_id} not found")
    db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
