"""Central FastAPI router module exports."""

from backend.routers import (
    auth,
    backup_sync,
    catalog,
    customers,
    dashboard,
    gst_reports,
    invoices,
    job_cards,
    purchases,
    settings,
    updates,
    vehicles,
)

__all__ = [
    "auth",
    "backup_sync",
    "catalog",
    "customers",
    "dashboard",
    "gst_reports",
    "invoices",
    "job_cards",
    "purchases",
    "settings",
    "updates",
    "vehicles",
]