"""ORM models: purchases (supplier ITC bills) and expenses (shop operating expenses)."""

from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Date, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Purchase(Base):
    """Supplier purchase bills recorded for Input Tax Credit (ITC) & GSTR-2B reconciliation."""

    __tablename__ = "purchases"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    supplier_name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    supplier_gstin: Mapped[str] = mapped_column(String(20), index=True, default="", nullable=False)
    supplier_phone: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    supplier_state_code: Mapped[str] = mapped_column(String(5), default="", nullable=False)
    bill_no: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    bill_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)

    is_inter_state: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    taxable_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    cgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    sgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    igst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    itc_eligible: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    reconciled_gstr2b: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    payment_status: Mapped[str] = mapped_column(String(20), default="paid", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )


class Expense(Base):
    """Day-to-day workshop operating expenses (rent, electricity, tools, salaries)."""

    __tablename__ = "expenses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(80), index=True, default="General", nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(40), default="Cash", nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    reference_no: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)