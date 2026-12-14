"""Pydantic schemas for dashboard metrics, notifications, GST reports, backups, and updates."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class TrendPoint(BaseModel):
    label: str
    revenue: float
    profit: float
    expenses: float


class CategoryStat(BaseModel):
    category: str
    amount: float
    count: int


class DashboardSummaryOut(BaseModel):
    total_revenue: float
    month_revenue: float
    invoice_count: int
    pending_receivables: float
    low_stock_count: int
    out_of_stock_count: int
    active_job_cards: int
    service_due_count: int
    total_expenses: float
    estimated_net_profit: float
    revenue_trend: list[TrendPoint] = Field(default_factory=list)
    category_breakdown: list[CategoryStat] = Field(default_factory=list)
    recent_invoices: list[dict[str, Any]] = Field(default_factory=list)
    recent_job_cards: list[dict[str, Any]] = Field(default_factory=list)


class NotificationItem(BaseModel):
    id: str
    category: str  # overdue | low_stock | gst | backup | service_due
    severity: str  # info | warning | danger
    title: str
    message: str
    link: str


class NotificationsOut(BaseModel):
    unread_count: int
    items: list[NotificationItem]


class Gstr3bSummaryOut(BaseModel):
    period: str
    taxable_outward_supplies: float
    output_igst: float
    output_cgst: float
    output_sgst: float
    itc_igst: float
    itc_cgst: float
    itc_sgst: float
    setoff_breakdown: dict[str, float]
    net_cash_igst: float
    net_cash_cgst: float
    net_cash_sgst: float
    total_net_cash_payable: float
    closing_itc_igst: float
    closing_itc_cgst: float
    closing_itc_sgst: float


class Gstr2bReconcileItem(BaseModel):
    purchase_id: int
    supplier_name: str
    supplier_gstin: str
    bill_no: str
    bill_date: str
    taxable_amount: float
    total_tax: float
    itc_eligible: bool
    reconciled_gstr2b: bool


class Gstr2bReportOut(BaseModel):
    period: str
    total_bills: int
    reconciled_count: int
    unreconciled_count: int
    eligible_itc_total: float
    reconciled_itc_total: float
    pending_itc_total: float
    items: list[Gstr2bReconcileItem]


class DatabaseStatusOut(BaseModel):
    db_path: str
    size_bytes: int
    table_counts: dict[str, int]
    last_backup_at: datetime | None = None
    google_drive_detected_path: str = ""
    google_drive_configured_path: str = ""
    google_drive_enabled: bool = False
    auto_mirror_backups: bool = False


class BackupLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    path: str
    size_bytes: int
    backup_type: str
    status: str
    notes: str
    created_at: datetime


class RestoreBackupIn(BaseModel):
    backup_path: str = Field(..., min_length=1)


class ResetDatabaseIn(BaseModel):
    tier: str = Field(..., pattern="^(transactions|business_data|factory)$")
    confirmation: str = Field(..., min_length=1)


class CloudSnapshotItem(BaseModel):
    filename: str
    path: str
    size_bytes: int
    modified_at: str


class UpdateCheckOut(BaseModel):
    current_version: str
    latest_version: str
    update_available: bool
    github_repo: str
    release_name: str = ""
    published_at: str = ""
    release_notes: str = ""
    download_url: str = ""
    asset_name: str = ""
    checked_at: str
    error: str | None = None