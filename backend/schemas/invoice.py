"""Pydantic schemas for invoices, quotations, payments, credit/debit notes, QR, and email."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class InvoiceItemIn(BaseModel):
    catalog_item_id: int | None = None
    item_name: str = Field(..., min_length=1, max_length=250)
    sku: str = ""
    hsn_sac: str = ""
    unit: str = "PCS"
    quantity: float = Field(default=1.0, gt=0.0)
    unit_price: float = Field(default=0.0, ge=0.0)
    discount_percent: float = Field(default=0.0, ge=0.0, le=100.0)
    gst_rate: float = Field(default=18.0, ge=0.0, le=28.0)
    serial_no: str = ""
    warranty_months: int = Field(default=0, ge=0, le=120)


class InvoiceItemOut(InvoiceItemIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    purchase_price_snapshot: float = 0.0
    taxable_value: float = 0.0
    cgst_amount: float = 0.0
    sgst_amount: float = 0.0
    igst_amount: float = 0.0
    line_total: float = 0.0


class InvoicePaymentIn(BaseModel):
    amount: float = Field(..., gt=0.0)
    payment_method: str = Field(default="Cash", max_length=40)
    reference_no: str = Field(default="", max_length=120)
    razorpay_qr_id: str = Field(default="", max_length=100)
    notes: str = ""


class InvoicePaymentOut(InvoicePaymentIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_id: int
    paid_at: datetime


class InvoiceCreate(BaseModel):
    doc_type: str = Field(default="tax_invoice", pattern="^(tax_invoice|quotation)$")
    issue_date: date | None = None
    due_date: date | None = None

    customer_id: int | None = None
    vehicle_id: int | None = None
    source_job_card_no: str = ""

    # Optional overrides / walk-in customer snapshots
    customer_name: str = ""
    customer_phone: str = ""
    customer_email: str = ""
    customer_gstin: str = ""
    customer_address: str = ""
    customer_state_code: str = ""
    vehicle_reg_no: str = ""
    vehicle_make_model: str = ""
    odometer_km: int | None = Field(default=None, ge=0)

    tax_inclusive: bool = False
    color_mode: str = Field(default="color", pattern="^(color|bw)$")
    discount_amount: float = Field(default=0.0, ge=0.0)
    notes: str = ""
    terms: str = ""

    items: list[InvoiceItemIn] = Field(..., min_length=1)
    initial_payments: list[InvoicePaymentIn] = Field(default_factory=list)


class InvoiceUpdate(BaseModel):
    issue_date: date | None = None
    due_date: date | None = None
    customer_name: str | None = None
    customer_phone: str | None = None
    customer_email: str | None = None
    customer_gstin: str | None = None
    customer_address: str | None = None
    customer_state_code: str | None = None
    vehicle_reg_no: str | None = None
    vehicle_make_model: str | None = None
    odometer_km: int | None = Field(default=None, ge=0)
    tax_inclusive: bool | None = None
    color_mode: str | None = Field(default=None, pattern="^(color|bw)$")
    discount_amount: float | None = Field(default=None, ge=0.0)
    notes: str | None = None
    terms: str | None = None
    items: list[InvoiceItemIn] | None = None


class CreditDebitNoteCreate(BaseModel):
    note_type: str = Field(..., pattern="^(credit_note|debit_note)$")
    original_invoice_id: int
    issue_date: date | None = None
    reason: str = Field(..., min_length=1)
    taxable_amount: float = Field(..., gt=0.0)
    gst_rate: float = Field(default=18.0, ge=0.0, le=28.0)


class CreditDebitNoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    note_no: str
    note_type: str
    original_invoice_id: int
    original_invoice_no: str = ""
    customer_name: str = ""
    issue_date: date
    reason: str
    taxable_amount: float
    gst_rate: float
    cgst_amount: float
    sgst_amount: float
    igst_amount: float
    grand_total: float
    created_at: datetime


class InvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_no: str
    doc_type: str
    status: str
    issue_date: date
    due_date: date | None

    customer_id: int | None
    vehicle_id: int | None
    source_job_card_no: str
    converted_to_invoice_id: int | None

    customer_name: str
    customer_phone: str
    customer_email: str
    customer_gstin: str
    customer_address: str
    customer_state_code: str
    vehicle_reg_no: str
    vehicle_make_model: str
    odometer_km: int | None

    place_of_supply_code: str
    is_inter_state: bool
    tax_inclusive: bool = False
    color_mode: str = "color"
    subtotal: float
    discount_amount: float
    taxable_amount: float
    cgst_amount: float
    sgst_amount: float
    igst_amount: float
    round_off: float
    grand_total: float
    amount_paid: float
    balance_due: float

    notes: str
    terms: str
    created_at: datetime
    updated_at: datetime

    items: list[InvoiceItemOut] = Field(default_factory=list)
    payments: list[InvoicePaymentOut] = Field(default_factory=list)
    notes_linked: list[CreditDebitNoteOut] = Field(default_factory=list)


class EmailInvoiceIn(BaseModel):
    recipient_email: str = Field(..., min_length=3, max_length=150)
    subject: str | None = None
    message: str | None = None
    color_mode: str | None = Field(default=None, pattern="^(color|bw)$")


class PaymentQRRequestIn(BaseModel):
    provider: str = Field(default="upi", pattern="^(upi|razorpay)$")
    amount: float | None = Field(default=None, gt=0.0)


class PaymentQROut(BaseModel):
    provider: str
    invoice_id: int
    invoice_no: str
    amount: float
    upi_uri: str = ""
    qr_image_base64: str = ""
    razorpay_qr_id: str = ""
    status: str = "active"
    message: str = ""