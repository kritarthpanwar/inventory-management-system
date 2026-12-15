"""CRUD routes for inventory items.

Every route requires a valid session JWT. A resident on a floor works on the
floor's shared list; otherwise they work on their own personal list. Items
outside the caller's scope always look like 404s, so ids can't be probed.

Multi-user safety:

* ``GET /items`` returns an ``ETag`` built from every item's id and version.
  Clients poll with ``If-None-Match`` and get a cheap ``304`` when nothing
  changed, which is how the UI stays live without websockets.
* ``PUT`` and ``DELETE`` take the version the client last saw. The write is a
  single conditional ``UPDATE ... WHERE version = :seen`` (or ``DELETE``), so
  of two people saving the same item at once, exactly one wins and the other
  gets ``409`` with the latest copy instead of silently clobbering it.
* ``POST`` rejects a second item with the same name on the same list (``409``)
  unless the client explicitly sends ``allow_duplicate``.
"""

from __future__ import annotations

import hashlib
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from fastapi.encoders import jsonable_encoder
from sqlalchemy import and_, delete, func, select, update
from sqlalchemy.orm import Session

from database import get_db
from models import Item, User
from routers.auth import get_current_user
from schemas import ItemCreate, ItemRead, ItemStatus, ItemUpdate


router = APIRouter(prefix="/items", tags=["items"])


def _scope(user: User):
    """SQL condition selecting the items ``user`` is allowed to see."""

    if user.floor_id is not None:
        return Item.floor_id == user.floor_id
    return and_(Item.user_id == user.id, Item.floor_id.is_(None))


def _display(user: Optional[User]) -> Optional[str]:
    if user is None:
        return None
    return user.name or user.email


def to_read(item: Item) -> ItemRead:
    return ItemRead(
        id=item.id,
        version=item.version,
        floor_id=item.floor_id,
        name=item.name,
        category=item.category,
        quantity=item.quantity,
        location=item.location,
        status=ItemStatus(item.status),
        notes=item.notes,
        added_by=_display(item.added_by) or "",
        updated_by=_display(item.updated_by),
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


def _get_scoped_item(db: Session, item_id: int, user: User) -> Optional[Item]:
    return db.scalar(
        select(Item).where(Item.id == item_id, _scope(user)).execution_options(populate_existing=True)
    )


def _conflict(item: Item, message: str, code: str = "conflict") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={"code": code, "message": message, "item": jsonable_encoder(to_read(item))},
    )


def _etag(items: List[Item]) -> str:
    digest = hashlib.sha1(",".join(f"{i.id}:{i.version}" for i in items).encode()).hexdigest()
    return f'W/"{digest[:20]}"'


@router.get("", response_model=List[ItemRead])
def list_items(
    response: Response,
    category: Optional[str] = Query(default=None, description="Filter by category (case-insensitive)"),
    status_filter: Optional[ItemStatus] = Query(default=None, alias="status", description="Filter by status"),
    if_none_match: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(Item).where(_scope(current_user)).order_by(Item.created_at.desc(), Item.id.desc())
    if category:
        # Case-insensitive match so "Books" and "books" behave the same.
        stmt = stmt.where(Item.category.ilike(category))
    if status_filter is not None:
        stmt = stmt.where(Item.status == status_filter.value)
    items = list(db.scalars(stmt).unique().all())

    etag = _etag(items)
    headers = {"ETag": etag, "Cache-Control": "no-cache"}
    if if_none_match and if_none_match.strip() == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    response.headers.update(headers)
    return [to_read(i) for i in items]


@router.post("", response_model=ItemRead, status_code=status.HTTP_201_CREATED)
def create_item(
    payload: ItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ItemRead:
    name = payload.name.strip()
    if not payload.allow_duplicate:
        existing = db.scalar(
            select(Item)
            .where(_scope(current_user), func.lower(Item.name) == name.lower())
            .limit(1)
        )
        if existing is not None:
            who = _display(existing.added_by) or "someone"
            raise _conflict(
                existing,
                f'"{existing.name}" is already on the list (added by {who}).',
                code="duplicate",
            )

    item = Item(
        user_id=current_user.id,
        floor_id=current_user.floor_id,
        name=name,
        category=payload.category.strip(),
        quantity=payload.quantity,
        location=payload.location,
        status=payload.status.value,
        notes=payload.notes,
        version=1,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return to_read(item)


@router.put("/{item_id}", response_model=ItemRead)
def update_item(
    item_id: int,
    payload: ItemUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ItemRead:
    data = payload.model_dump(exclude_unset=True)
    expected_version = data.pop("version", None)
    if data.get("status") is not None:
        # Enum -> string for storage.
        data["status"] = ItemStatus(data["status"]).value
    for key in ("name", "category"):
        if isinstance(data.get(key), str):
            data[key] = data[key].strip()

    if not data:
        item = _get_scoped_item(db, item_id, current_user)
        if item is None:
            raise HTTPException(status_code=404, detail=f"Item {item_id} not found")
        return to_read(item)

    stmt = update(Item).where(Item.id == item_id, _scope(current_user))
    if expected_version is not None:
        stmt = stmt.where(Item.version == expected_version)
    stmt = stmt.values(
        **data,
        version=Item.version + 1,
        updated_by_id=current_user.id,
        updated_at=func.now(),
    ).execution_options(synchronize_session=False)

    result = db.execute(stmt)
    db.commit()

    item = _get_scoped_item(db, item_id, current_user)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Item {item_id} not found")
    if result.rowcount == 0:
        who = _display(item.updated_by or item.added_by) or "someone"
        raise _conflict(item, f'"{item.name}" was changed by {who} while you were editing it.')
    return to_read(item)


@router.delete(
    "/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def delete_item(
    item_id: int,
    version: Optional[int] = Query(default=None, ge=1, description="Version the client last saw"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    stmt = delete(Item).where(Item.id == item_id, _scope(current_user))
    if version is not None:
        stmt = stmt.where(Item.version == version)
    result = db.execute(stmt.execution_options(synchronize_session=False))
    db.commit()

    if result.rowcount == 0:
        item = _get_scoped_item(db, item_id, current_user)
        if item is None:
            raise HTTPException(status_code=404, detail=f"Item {item_id} not found")
        who = _display(item.updated_by or item.added_by) or "someone"
        raise _conflict(item, f'"{item.name}" was just changed by {who}. Check it before deleting.')
    return Response(status_code=status.HTTP_204_NO_CONTENT)
