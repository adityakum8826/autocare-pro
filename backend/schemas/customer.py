"""Pydantic schemas for customers and account ledger."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CustomerBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    phone: str = Field(default="", max_length=30)
    email: str = Field(default="", max_length=150)
    gstin: str = Field(default="", max_length=20)
    billing_address: str = ""
    shipping_address: str = ""
    state_name: str = ""
    state_code: str = ""
    opening_balance: float = 0.0
    notes: str = ""
    is_active: bool = True

    @field_validator("gstin")
    @classmethod
    def _normalize_gstin(cls, value: str) -> str:
        return value.strip().upper()


class CustomerCreate(CustomerBase):
    pass


class CustomerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=150)
    gstin: str | None = Field(default=None, max_length=20)
    billing_address: str | None = None
    shipping_address: str | None = None
    state_name: str | None = None
    state_code: str | None = None
    opening_balance: float | None = None
    notes: str | None = None
    is_active: bool | None = None

    @field_validator("gstin")
    @classmethod
    def _normalize_gstin(cls, value: str | None) -> str | None:
        return value.strip().upper() if value is not None else None


class CustomerOut(CustomerBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime
    vehicle_count: int = 0
    total_billed: float = 0.0
    total_paid: float = 0.0
    pending_balance: float = 0.0


class CustomerLedgerEntry(BaseModel):
    entry_date: date
    doc_type: str  # opening | invoice | payment | credit_note | debit_note
    reference_no: str
    description: str
    debit: float = 0.0
    credit: float = 0.0
    running_balance: float = 0.0


class CustomerLedgerOut(BaseModel):
    customer: CustomerOut
    total_billed: float
    total_paid: float
    pending_balance: float
    entries: list[CustomerLedgerEntry]