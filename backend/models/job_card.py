"""ORM models: job_cards and job_card_items (workshop service bay intake & workflow)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.core.database import Base

if TYPE_CHECKING:
    from backend.models.customer import Customer
    from backend.models.invoice import Invoice
    from backend.models.vehicle import Vehicle


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


JOB_CARD_STATUSES = (
    "Checked-In",
    "Diagnosing",
    "Waiting for Parts",
    "In Repair",
    "Washing/QC",
    "Ready for Delivery",
    "Delivered",
    "Cancelled",
)


class JobCard(Base):
    """Workshop vehicle drop-off, repair tracking, advance payment, and invoice conversion."""

    __tablename__ = "job_cards"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    job_card_no: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    customer_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("customers.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    vehicle_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("vehicles.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )

    odometer_in: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fuel_level: Mapped[str] = mapped_column(String(30), default="Half", nullable=False)
    reported_complaints: Mapped[str] = mapped_column(Text, default="", nullable=False)
    mechanic_assigned: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    accessories_received: Mapped[str] = mapped_column(Text, default="", nullable=False)
    estimated_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    advance_paid: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    status: Mapped[str] = mapped_column(String(40), index=True, default="Checked-In", nullable=False)

    next_service_due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    next_service_due_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    linked_invoice_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("invoices.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )

    customer: Mapped["Customer"] = relationship(back_populates="job_cards")
    vehicle: Mapped["Vehicle"] = relationship(back_populates="job_cards")
    linked_invoice: Mapped["Invoice | None"] = relationship(foreign_keys=[linked_invoice_id])
    items: Mapped[list["JobCardItem"]] = relationship(
        back_populates="job_card",
        cascade="all, delete-orphan",
    )


class JobCardItem(Base):
    """Spare parts and labour (SAC 998729) staged on a Job Card prior to billing."""

    __tablename__ = "job_card_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    job_card_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("job_cards.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    catalog_item_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("catalog_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    item_name: Mapped[str] = mapped_column(String(250), nullable=False)
    sku: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    hsn_sac: Mapped[str] = mapped_column(String(20), default="998729", nullable=False)
    unit: Mapped[str] = mapped_column(String(15), default="PCS", nullable=False)
    quantity: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    unit_price: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    gst_rate: Mapped[float] = mapped_column(Float, default=18.0, nullable=False)
    serial_no: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    warranty_months: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    job_card: Mapped["JobCard"] = relationship(back_populates="items")