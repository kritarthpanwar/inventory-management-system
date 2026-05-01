"""FastAPI application entry point.

Run locally with::

    uvicorn main:app --reload
"""

from __future__ import annotations

import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from database import Base, engine
from routers import auth, items


load_dotenv()


def _parse_cors_origins(raw: str | None) -> list[str]:
    if not raw:
        return ["*"]
    parts = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return parts or ["*"]


app = FastAPI(
    title="Dorm Inventory Manager API",
    description="Track personal items while moving dorms.",
    version="1.0.0",
)

cors_origins = _parse_cors_origins(os.getenv("CORS_ORIGINS"))
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    # Auto-create tables for local SQLite development. For production-style
    # deployments swap this out for a proper migration tool (e.g. Alembic).
    Base.metadata.create_all(bind=engine)


@app.get("/", tags=["meta"])
def root() -> dict[str, str]:
    return {"status": "ok", "service": "inventory-api"}


@app.get("/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "healthy"}


app.include_router(auth.router)
app.include_router(items.router)
