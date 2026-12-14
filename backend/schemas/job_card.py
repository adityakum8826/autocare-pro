"""Pydantic schemas for workshop job cards and 1-click invoice conversion."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.models.job_card import JOB_CARD_STATUSES


class JobCardItemIn(BaseModel):
    catalog_item_id: int | None = None
    item_name: str = Field(..., min_length=1, max_length=250)
    sku: str = ""
    hsn_sac: str = "998729"
    unit: str = "PCS"
    quantity: float = Field(default=1.0, gt=0.0)
    unit_price: float = Field(default=0.0, ge=0.0)
    gst_rate: float = Field(default=18.0, ge=0.0, le=28.0)
    serial_no: str = ""
    warranty_months: int = Field(default=0, ge=0, le=120)


class JobCardItemOut(JobCardItemIn):
    model_config = ConfigDict(from_attributes=True)

    id: int


class JobCardCreate(BaseModel):
    customer_id: int
    vehicle_id: int
    odometer_in: int = Field(default=0, ge=0)
    fuel_level: str = Field(default="Half", max_length=30)
    reported_complaints: str = ""
    mechanic_assigned: str = Field(default="", max_length=120)
    accessories_received: str = ""
    estimated_cost: float = Field(default=0.0, ge=0.0)
    advance_paid: float = Field(default=0.0, ge=0.0)
    status: str = "Checked-In"
    next_service_due_date: date | None = None
    next_service_due_km: int | None = Field(default=None, ge=0)
    notes: str = ""
    items: list[JobCardItemIn] = Field(default_factory=list)

    @field_validator("status")
    @classmethod
    def _validate_status(cls, value: str) -> str:
        if value not in JOB_CARD_STATUSES:
            raise ValueError(f"Status must be one of {JOB_CARD_STATUSES}")
        return value


class JobCardUpdate(BaseModel):
    odometer_in: int | None = Field(default=None, ge=0)
    fuel_level: str | None = Field(default=None, max_length=30)
    reported_complaints: str | None = None
    mechanic_assigned: str | None = Field(default=None, max_length=120)
    accessories_received: str | None = None
    estimated_cost: float | None = Field(default=None, ge=0.0)
    advance_paid: float | None = Field(default=None, ge=0.0)
    status: str | None = None
    next_service_due_date: date | None = None
    next_service_due_km: int | None = Field(default=None, ge=0)
    notes: str | None = None
    items: list[JobCardItemIn] | None = None

    @field_validator("status")
    @classmethod
    def _validate_status(cls, value: str | None) -> str | None:
        if value is not None and value not in JOB_CARD_STATUSES:
            raise ValueError(f"Status must be one of {JOB_CARD_STATUSES}")
        return value


class JobCardStatusUpdateIn(BaseModel):
    status: str

    @field_validator("status")
    @classmethod
    def _validate_status(cls, value: str) -> str:
        if value not in JOB_CARD_STATUSES:
            raise ValueError(f"Status must be one of {JOB_CARD_STATUSES}")
        return value


class JobCardConvertToInvoiceIn(BaseModel):
    issue_date: date | None = None
    due_date: date | None = None
    discount_amount: float = Field(default=0.0, ge=0.0)
    notes: str = ""
    terms: str = ""
    mark_delivered: bool = True


class JobCardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    job_card_no: str
    customer_id: int
    vehicle_id: int
    customer_name: str = ""
    customer_phone: str = ""
    vehicle_reg_no: str = ""
    vehicle_type: str = ""
    vehicle_make_model: str = ""
    odometer_in: int
    fuel_level: str
    reported_complaints: str
    mechanic_assigned: str
    accessories_received: str
    estimated_cost: float
    advance_paid: float
    status: str
    next_service_due_date: date | None
    next_service_due_km: int | None
    notes: str
    linked_invoice_id: int | None
    linked_invoice_no: str = ""
    items: list[JobCardItemOut] = Field(default_factory=list)
    items_estimated_total: float = 0.0
    created_at: datetime
    updated_at: datetime