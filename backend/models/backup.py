"""ORM model: backup_logs."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class BackupLog(Base):
    """Audit trail of local, pre-restore, and Google Drive database snapshots."""

    __tablename__ = "backup_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    path: Mapped[str] = mapped_column(String(600), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    backup_type: Mapped[str] = mapped_column(
        String(30),
        index=True,
        default="local",
        nullable=False,
    )  # local | google_drive | pre_restore | auto
    status: Mapped[str] = mapped_column(String(20), default="success", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)