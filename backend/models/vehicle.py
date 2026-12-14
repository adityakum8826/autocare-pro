"""ORM model: vehicles (number plate lookup, odometer, next service due)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.core.database import Base

if TYPE_CHECKING:
    from backend.models.customer import Customer
    from backend.models.invoice import Invoice
    from backend.models.job_card import JobCard


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Vehicle(Base):
    """Registered customer bike, scooter, or automobile for workshop intake & service reminders."""

    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    customer_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("customers.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    registration_no: Mapped[str] = mapped_column(
        String(30),
        unique=True,
        index=True,
        nullable=False,
    )
    vehicle_type: Mapped[str] = mapped_column(
        String(30),
        default="Bike",
        nullable=False,
    )  # Bike, Scooter, Car, Commercial
    make_model: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    fuel_type: Mapped[str] = mapped_column(String(30), default="Petrol", nullable=False)
    color: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    chassis_no: Mapped[str] = mapped_column(String(60), default="", nullable=False)
    engine_no: Mapped[str] = mapped_column(String(60), default="", nullable=False)
    last_odometer_km: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    next_service_due_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    next_service_due_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )

    customer: Mapped["Customer"] = relationship(back_populates="vehicles")
    job_cards: Mapped[list["JobCard"]] = relationship(back_populates="vehicle")
    invoices: Mapped[list["Invoice"]] = relationship(back_populates="vehicle")