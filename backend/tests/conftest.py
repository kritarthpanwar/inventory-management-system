"""Test setup: a throwaway SQLite database and locally minted session JWTs."""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

_DB_DIR = tempfile.mkdtemp(prefix="inventory-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{_DB_DIR}/test.db"
os.environ["JWT_SECRET"] = "test-secret-not-used-anywhere-else-0123456789"
os.environ.setdefault("GOOGLE_CLIENT_ID", "test-client-id")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from database import Base, SessionLocal, engine  # noqa: E402
from main import app  # noqa: E402
from models import User  # noqa: E402
from routers.auth import _create_session_jwt  # noqa: E402


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    with TestClient(app) as c:  # runs startup: create_all + migrations
        yield c


@pytest.fixture()
def make_user(client):
    """Create a user and return request headers carrying their session JWT."""

    def _make(name: str) -> dict[str, str]:
        with SessionLocal() as db:
            user = User(email=f"{name.lower()}@example.test", name=name)
            db.add(user)
            db.commit()
            db.refresh(user)
            token, _ = _create_session_jwt(user)
        return {"Authorization": f"Bearer {token}"}

    return _make
