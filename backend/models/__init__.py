"""Central ORM model exports so SQLAlchemy registers every table on init_db()."""

from backend.models.backup import BackupLog
from backend.models.catalog import CatalogItem, ProductBundle, ProductBundleItem
from backend.models.customer import Customer
from backend.models.invoice import CreditDebitNote, Invoice, InvoiceItem, InvoicePayment
from backend.models.job_card import JOB_CARD_STATUSES, JobCard, JobCardItem
from backend.models.purchase import Expense, Purchase
from backend.models.settings import BusinessSettings
from backend.models.vehicle import Vehicle

__all__ = [
    "BackupLog",
    "BusinessSettings",
    "CatalogItem",
    "CreditDebitNote",
    "Customer",
    "Expense",
    "Invoice",
    "InvoiceItem",
    "InvoicePayment",
    "JOB_CARD_STATUSES",
    "JobCard",
    "JobCardItem",
    "ProductBundle",
    "ProductBundleItem",
    "Purchase",
    "Vehicle",
]