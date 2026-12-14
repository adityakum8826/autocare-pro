"""ORM models: invoices, invoice_items, invoice_payments, credit_debit_notes."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.core.database import Base

if TYPE_CHECKING:
    from backend.models.customer import Customer
    from backend.models.vehicle import Vehicle


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Invoice(Base):
    """GST Tax Invoice or Quotation/Estimate with frozen customer & vehicle snapshots."""

    __tablename__ = "invoices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    invoice_no: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    doc_type: Mapped[str] = mapped_column(
        String(20),
        index=True,
        default="tax_invoice",
        nullable=False,
    )  # tax_invoice | quotation
    status: Mapped[str] = mapped_column(
        String(20),
        index=True,
        default="unpaid",
        nullable=False,
    )  # draft | unpaid | partial | paid | cancelled | converted

    issue_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    due_date: Mapped[date | None] = mapped_column(Date, index=True, nullable=True)

    customer_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("customers.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    vehicle_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("vehicles.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    source_job_card_no: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    converted_to_invoice_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Customer & Vehicle Snapshots (preserved even if customer profile changes later)
    customer_name: Mapped[str] = mapped_column(String(200), nullable=False)
    customer_phone: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    customer_email: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    customer_gstin: Mapped[str] = mapped_column(String(20), default="", nullable=False)
    customer_address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    customer_state_code: Mapped[str] = mapped_column(String(5), default="", nullable=False)
    vehicle_reg_no: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    vehicle_make_model: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    odometer_km: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Tax Mode, Print Color Mode & Totals
    place_of_supply_code: Mapped[str] = mapped_column(String(5), default="", nullable=False)
    is_inter_state: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    tax_inclusive: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    color_mode: Mapped[str] = mapped_column(String(10), default="color", nullable=False)  # color | bw
    subtotal: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    discount_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    taxable_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    cgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    sgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    igst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    round_off: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    grand_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    amount_paid: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    balance_due: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    terms: Mapped[str] = mapped_column(Text, default="", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )

    customer: Mapped["Customer | None"] = relationship(back_populates="invoices")
    vehicle: Mapped["Vehicle | None"] = relationship(back_populates="invoices")
    items: Mapped[list["InvoiceItem"]] = relationship(
        back_populates="invoice",
        cascade="all, delete-orphan",
    )
    payments: Mapped[list["InvoicePayment"]] = relationship(
        back_populates="invoice",
        cascade="all, delete-orphan",
    )
    notes_linked: Mapped[list["CreditDebitNote"]] = relationship(
        back_populates="original_invoice",
        cascade="all, delete-orphan",
    )


class InvoiceItem(Base):
    """Individual line item (spare part or service labour) inside an Invoice or Quotation."""

    __tablename__ = "invoice_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    invoice_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("invoices.id", ondelete="CASCADE"),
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
    hsn_sac: Mapped[str] = mapped_column(String(20), default="", nullable=False)
    unit: Mapped[str] = mapped_column(String(15), default="PCS", nullable=False)
    quantity: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    purchase_price_snapshot: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    unit_price: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    discount_percent: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    taxable_value: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    gst_rate: Mapped[float] = mapped_column(Float, default=18.0, nullable=False)
    cgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    sgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    igst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    line_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    serial_no: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    warranty_months: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    invoice: Mapped["Invoice"] = relationship(back_populates="items")


class InvoicePayment(Base):
    """Full, partial, split, or job-card advance payment entries for an Invoice."""

    __tablename__ = "invoice_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    invoice_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("invoices.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    payment_method: Mapped[str] = mapped_column(
        String(40),
        default="Cash",
        nullable=False,
    )  # Cash | UPI | Bank Transfer | Card | Advance Adjusted
    reference_no: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    razorpay_qr_id: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    paid_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)

    invoice: Mapped["Invoice"] = relationship(back_populates="payments")


class CreditDebitNote(Base):
    """GST Credit Notes and Debit Notes linked to an original Tax Invoice."""

    __tablename__ = "credit_debit_notes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    note_no: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    note_type: Mapped[str] = mapped_column(
        String(20),
        index=True,
        nullable=False,
    )  # credit_note | debit_note
    original_invoice_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("invoices.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    issue_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="", nullable=False)

    taxable_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    gst_rate: Mapped[float] = mapped_column(Float, default=18.0, nullable=False)
    cgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    sgst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    igst_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    grand_total: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)

    original_invoice: Mapped["Invoice"] = relationship(back_populates="notes_linked")