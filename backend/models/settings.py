"""ORM model: business_settings."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class BusinessSettings(Base):
    """Single-row table storing shop identity, GST, Bank/UPI, Razorpay, SMTP, and numbering."""

    __tablename__ = "business_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)

    # Shop Identity (zero hardcoded defaults)
    shop_name: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    tagline: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    gstin: Mapped[str] = mapped_column(String(20), default="", nullable=False)
    state_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    state_code: Mapped[str] = mapped_column(String(5), default="", nullable=False)
    address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    phone: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    email: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    logo_path: Mapped[str] = mapped_column(String(500), default="", nullable=False)

    # Bank & Payment Collection
    bank_name: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    account_holder_name: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    account_number: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    ifsc_code: Mapped[str] = mapped_column(String(20), default="", nullable=False)
    branch_name: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    upi_id: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    razorpay_key_id: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    razorpay_key_secret: Mapped[str] = mapped_column(String(200), default="", nullable=False)

    # Gmail SMTP Delivery
    gmail_address: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    gmail_app_password: Mapped[str] = mapped_column(String(120), default="", nullable=False)

    # Document Prefixes & Counters
    invoice_prefix: Mapped[str] = mapped_column(String(20), default="INV-", nullable=False)
    invoice_next_number: Mapped[int] = mapped_column(Integer, default=1001, nullable=False)
    quotation_prefix: Mapped[str] = mapped_column(String(20), default="EST-", nullable=False)
    quotation_next_number: Mapped[int] = mapped_column(Integer, default=1001, nullable=False)
    credit_note_prefix: Mapped[str] = mapped_column(String(20), default="CN-", nullable=False)
    credit_note_next_number: Mapped[int] = mapped_column(Integer, default=1001, nullable=False)
    debit_note_prefix: Mapped[str] = mapped_column(String(20), default="DN-", nullable=False)
    debit_note_next_number: Mapped[int] = mapped_column(Integer, default=1001, nullable=False)
    job_card_prefix: Mapped[str] = mapped_column(String(20), default="JC-", nullable=False)
    job_card_next_number: Mapped[int] = mapped_column(Integer, default=1001, nullable=False)

    # Tax, Print & Backup Preferences
    default_gst_rate: Mapped[float] = mapped_column(Float, default=18.0, nullable=False)
    pdf_accent_color: Mapped[str] = mapped_column(String(20), default="#0f4c81", nullable=False)
    invoice_terms: Mapped[str] = mapped_column(Text, default="", nullable=False)
    auto_backup_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    auto_backup_interval_days: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )