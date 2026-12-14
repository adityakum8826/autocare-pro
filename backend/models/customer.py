"""ORM model: customers."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.core.database import Base

if TYPE_CHECKING:
    from backend.models.invoice import Invoice
    from backend.models.job_card import JobCard
    from backend.models.vehicle import Vehicle


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Customer(Base):
    """Customer profile and account ledger identity."""

    __tablename__ = "customers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    phone: Mapped[str] = mapped_column(String(30), index=True, default="", nullable=False)
    email: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    gstin: Mapped[str] = mapped_column(String(20), default="", nullable=False)
    billing_address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    shipping_address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    state_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    state_code: Mapped[str] = mapped_column(String(5), default="", nullable=False)
    opening_balance: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )

    vehicles: Mapped[list["Vehicle"]] = relationship(
        back_populates="customer",
        cascade="all, delete-orphan",
    )
    job_cards: Mapped[list["JobCard"]] = relationship(back_populates="customer")
    invoices: Mapped[list["Invoice"]] = relationship(back_populates="customer")