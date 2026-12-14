"""Pydantic schemas for business profile, GSTIN, Bank/UPI, SMTP, and cloud/update config."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class BusinessSettingsBase(BaseModel):
    shop_name: str = ""
    tagline: str = ""
    gstin: str = ""
    state_name: str = ""
    state_code: str = ""
    address: str = ""
    phone: str = ""
    email: str = ""
    logo_path: str = ""

    bank_name: str = ""
    account_holder_name: str = ""
    account_number: str = ""
    ifsc_code: str = ""
    branch_name: str = ""
    upi_id: str = ""
    razorpay_key_id: str = ""

    gmail_address: str = ""

    invoice_prefix: str = "INV-"
    invoice_next_number: int = Field(default=1001, ge=1)
    quotation_prefix: str = "EST-"
    quotation_next_number: int = Field(default=1001, ge=1)
    credit_note_prefix: str = "CN-"
    credit_note_next_number: int = Field(default=1001, ge=1)
    debit_note_prefix: str = "DN-"
    debit_note_next_number: int = Field(default=1001, ge=1)
    job_card_prefix: str = "JC-"
    job_card_next_number: int = Field(default=1001, ge=1)

    default_gst_rate: float = Field(default=18.0, ge=0.0, le=28.0)
    pdf_accent_color: str = "#0f4c81"
    invoice_terms: str = ""
    auto_backup_enabled: bool = True
    auto_backup_interval_days: int = Field(default=1, ge=1, le=30)


class BusinessSettingsUpdate(BaseModel):
    shop_name: str | None = None
    tagline: str | None = None
    gstin: str | None = None
    state_name: str | None = None
    state_code: str | None = None
    address: str | None = None
    phone: str | None = None
    email: str | None = None
    logo_path: str | None = None

    bank_name: str | None = None
    account_holder_name: str | None = None
    account_number: str | None = None
    ifsc_code: str | None = None
    branch_name: str | None = None
    upi_id: str | None = None
    razorpay_key_id: str | None = None
    razorpay_key_secret: str | None = None

    gmail_address: str | None = None
    gmail_app_password: str | None = None

    invoice_prefix: str | None = None
    invoice_next_number: int | None = Field(default=None, ge=1)
    quotation_prefix: str | None = None
    quotation_next_number: int | None = Field(default=None, ge=1)
    credit_note_prefix: str | None = None
    credit_note_next_number: int | None = Field(default=None, ge=1)
    debit_note_prefix: str | None = None
    debit_note_next_number: int | None = Field(default=None, ge=1)
    job_card_prefix: str | None = None
    job_card_next_number: int | None = Field(default=None, ge=1)

    default_gst_rate: float | None = Field(default=None, ge=0.0, le=28.0)
    pdf_accent_color: str | None = None
    invoice_terms: str | None = None
    auto_backup_enabled: bool | None = None
    auto_backup_interval_days: int | None = Field(default=None, ge=1, le=30)


class BusinessSettingsOut(BusinessSettingsBase):
    """Secrets are strictly masked on GET responses (Zero-Hardcoding & Secret Masking Policy)."""

    model_config = ConfigDict(from_attributes=True)

    id: int = 1
    has_razorpay_secret: bool = False
    razorpay_key_secret_masked: str = ""
    has_gmail_app_password: bool = False
    gmail_app_password_masked: str = ""
    updated_at: datetime | None = None


class CloudUpdateConfigOut(BaseModel):
    github_repo: str = ""
    last_update_check: str | None = None
    google_drive_enabled: bool = False
    google_drive_folder: str = ""
    auto_mirror_backups: bool = False
    max_cloud_snapshots: int = 20


class CloudUpdateConfigUpdate(BaseModel):
    github_repo: str | None = None
    google_drive_enabled: bool | None = None
    google_drive_folder: str | None = None
    auto_mirror_backups: bool | None = None
    max_cloud_snapshots: int | None = Field(default=None, ge=1, le=100)


class ReleaseNoteItem(BaseModel):
    version: str
    date: str
    title: str
    notes: list[str]


class AppVersionOut(BaseModel):
    app_name: str
    display_name: str
    version: str
    releases: list[dict[str, Any]]