"""SQLAlchemy engine, SessionLocal, Base, and SQLite PRAGMA + lightweight column migration setup."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.core.config import DB_PATH, ensure_directories

ensure_directories()

DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
    pool_pre_ping=True,
    future=True,
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
    """Enforce foreign keys and WAL mode on every SQLite connection."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()


SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    class_=Session,
)


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy ORM models."""


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _run_lightweight_migrations() -> None:
    """Safely add newly introduced columns to existing SQLite tables without losing data."""
    with engine.begin() as conn:
        cols = {
            row[1]
            for row in conn.execute(text("PRAGMA table_info(invoices)")).fetchall()
        }
        if cols:
            if "tax_inclusive" not in cols:
                conn.execute(
                    text("ALTER TABLE invoices ADD COLUMN tax_inclusive BOOLEAN NOT NULL DEFAULT 0")
                )
            if "color_mode" not in cols:
                conn.execute(
                    text("ALTER TABLE invoices ADD COLUMN color_mode VARCHAR(10) NOT NULL DEFAULT 'color'")
                )


def init_db() -> None:
    """Register all ORM models, create missing tables, and apply lightweight column migrations."""
    ensure_directories()
    import backend.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _run_lightweight_migrations()