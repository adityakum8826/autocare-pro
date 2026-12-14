"""Pydantic schemas for supplier purchases (ITC) and shop operating expenses."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class PurchaseCreate(BaseModel):
    supplier_name: str = Field(..., min_length=1, max_length=200)
    supplier_gstin: str = Field(default="", max_length=20)
    supplier_phone: str = Field(default="", max_length=30)
    supplier_state_code: str = Field(default="", max_length=5)
    bill_no: str = Field(..., min_length=1, max_length=60)
    bill_date: date
    is_inter_state: bool | None = None
    taxable_amount: float = Field(..., ge=0.0)
    gst_rate: float | None = Field(default=None, ge=0.0, le=28.0)
    cgst_amount: float = Field(default=0.0, ge=0.0)
    sgst_amount: float = Field(default=0.0, ge=0.0)
    igst_amount: float = Field(default=0.0, ge=0.0)
    itc_eligible: bool = True
    reconciled_gstr2b: bool = False
    payment_status: str = Field(default="paid", pattern="^(paid|unpaid|partial)$")
    notes: str = ""

    @field_validator("supplier_gstin")
    @classmethod
    def _normalize_gstin(cls, value: str) -> str:
        return value.strip().upper()


class PurchaseUpdate(BaseModel):
    supplier_name: str | None = Field(default=None, min_length=1, max_length=200)
    supplier_gstin: str | None = Field(default=None, max_length=20)
    supplier_phone: str | None = Field(default=None, max_length=30)
    supplier_state_code: str | None = Field(default=None, max_length=5)
    bill_no: str | None = Field(default=None, min_length=1, max_length=60)
    bill_date: date | None = None
    is_inter_state: bool | None = None
    taxable_amount: float | None = Field(default=None, ge=0.0)
    cgst_amount: float | None = Field(default=None, ge=0.0)
    sgst_amount: float | None = Field(default=None, ge=0.0)
    igst_amount: float | None = Field(default=None, ge=0.0)
    itc_eligible: bool | None = None
    reconciled_gstr2b: bool | None = None
    payment_status: str | None = Field(default=None, pattern="^(paid|unpaid|partial)$")
    notes: str | None = None

    @field_validator("supplier_gstin")
    @classmethod
    def _normalize_gstin(cls, value: str | None) -> str | None:
        return value.strip().upper() if value is not None else None


class PurchaseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    supplier_name: str
    supplier_gstin: str
    supplier_phone: str
    supplier_state_code: str
    bill_no: str
    bill_date: date
    is_inter_state: bool
    taxable_amount: float
    cgst_amount: float
    sgst_amount: float
    igst_amount: float
    total_amount: float
    itc_eligible: bool
    reconciled_gstr2b: bool
    payment_status: str
    notes: str
    created_at: datetime
    updated_at: datetime


class ExpenseCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    category: str = Field(default="General", max_length=80)
    amount: float = Field(..., gt=0.0)
    payment_method: str = Field(default="Cash", max_length=40)
    expense_date: date
    reference_no: str = Field(default="", max_length=100)
    notes: str = ""


class ExpenseUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    category: str | None = Field(default=None, max_length=80)
    amount: float | None = Field(default=None, gt=0.0)
    payment_method: str | None = Field(default=None, max_length=40)
    expense_date: date | None = None
    reference_no: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class ExpenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    category: str
    amount: float
    payment_method: str
    expense_date: date
    reference_no: str
    notes: str
    created_at: datetime