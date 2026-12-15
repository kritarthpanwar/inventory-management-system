"""Tiny additive schema migrations, run at startup.

``Base.metadata.create_all`` creates missing *tables* but never adds columns to
tables that already exist. Databases created before shared floors existed are
missing a few columns, so this adds them in place. Every step only adds, never
drops or rewrites, so it is safe to run on every boot and on live data.
Existing items keep ``floor_id = NULL``: they stay on their owner's personal
list until that person moves them.
"""

from __future__ import annotations

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

# (table, column, DDL type clause). Kept portable between SQLite and Postgres.
_ADDED_COLUMNS: tuple[tuple[str, str, str], ...] = (
    ("users", "floor_id", "INTEGER REFERENCES floors(id) ON DELETE SET NULL"),
    ("items", "floor_id", "INTEGER REFERENCES floors(id) ON DELETE CASCADE"),
    ("items", "version", "INTEGER NOT NULL DEFAULT 1"),
    ("items", "updated_by_id", "INTEGER REFERENCES users(id) ON DELETE SET NULL"),
)

_INDEXES: tuple[str, ...] = (
    "CREATE INDEX IF NOT EXISTS ix_users_floor_id ON users (floor_id)",
    "CREATE INDEX IF NOT EXISTS ix_items_floor_id ON items (floor_id)",
    "CREATE INDEX IF NOT EXISTS ix_items_floor_category ON items (floor_id, category)",
)


def upgrade(engine: Engine) -> list[str]:
    """Add any missing columns and indexes. Returns the columns it added."""

    added: list[str] = []
    inspector = inspect(engine)
    existing = {
        table: {col["name"] for col in inspector.get_columns(table)}
        for table in {t for t, _, _ in _ADDED_COLUMNS}
        if inspector.has_table(table)
    }
    with engine.begin() as conn:
        for table, column, ddl in _ADDED_COLUMNS:
            if table in existing and column not in existing[table]:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
                added.append(f"{table}.{column}")
        for stmt in _INDEXES:
            conn.execute(text(stmt))
    return added
