"""Database engine, session factory, and declarative base.

Loads ``DATABASE_URL`` from the environment (with a sensible SQLite default
for local development) and exposes a FastAPI-friendly ``get_db`` dependency.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Generator

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session


load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./inventory.db")

_url = make_url(DATABASE_URL)
_is_sqlite = _url.drivername.startswith("sqlite")

# When pointing SQLite at a path on a mounted disk (e.g. Render's
# /var/data/inventory.db), the directory must already exist before SQLite can
# create the file on first boot. Creating it here is a no-op for paths that
# already exist (including the local "./inventory.db" default).
if _is_sqlite and _url.database and _url.database != ":memory:":
    _db_path = Path(_url.database)
    if _db_path.parent and str(_db_path.parent) not in ("", "."):
        _db_path.parent.mkdir(parents=True, exist_ok=True)

# SQLite needs this flag when used with FastAPI's threaded request handling.
connect_args = {"check_same_thread": False} if _is_sqlite else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, future=True)


class Base(DeclarativeBase):
    """Shared declarative base for all ORM models."""


def get_db() -> Generator[Session, None, None]:
    """Yield a SQLAlchemy session and ensure it is closed after the request."""

    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
