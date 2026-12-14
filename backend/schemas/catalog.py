"""Pydantic schemas for spare parts, fast pricing grid, bulk ops, and service kits."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

VALID_GST_RATES = {0.0, 5.0, 12.0, 18.0, 28.0}


class CatalogItemBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=250)
    sku: str = Field(..., min_length=1, max_length=80)
    hsn_sac: str = Field(default="87141090", max_length=20)
    item_type: str = Field(default="part", pattern="^(part|service)$")
    category: str = Field(default="ENG", max_length=30)
    unit: str = Field(default="PCS", max_length=15)
    purchase_price: float = Field(default=0.0, ge=0.0)
    selling_price: float = Field(default=0.0, ge=0.0)
    gst_rate: float = Field(default=18.0)
    warranty_months: int = Field(default=0, ge=0, le=120)
    stock_qty: float = Field(default=0.0, ge=0.0)
    low_stock_threshold: float = Field(default=5.0, ge=0.0)
    is_active: bool = True
    description: str = ""

    @field_validator("sku")
    @classmethod
    def _normalize_sku(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("gst_rate")
    @classmethod
    def _validate_gst_rate(cls, value: float) -> float:
        if float(value) not in VALID_GST_RATES:
            raise ValueError(f"GST rate must be one of {sorted(VALID_GST_RATES)}")
        return float(value)


class CatalogItemCreate(CatalogItemBase):
    pass


class CatalogItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=250)
    sku: str | None = Field(default=None, min_length=1, max_length=80)
    hsn_sac: str | None = Field(default=None, max_length=20)
    item_type: str | None = Field(default=None, pattern="^(part|service)$")
    category: str | None = Field(default=None, max_length=30)
    unit: str | None = Field(default=None, max_length=15)
    purchase_price: float | None = Field(default=None, ge=0.0)
    selling_price: float | None = Field(default=None, ge=0.0)
    gst_rate: float | None = None
    warranty_months: int | None = Field(default=None, ge=0, le=120)
    stock_qty: float | None = Field(default=None, ge=0.0)
    low_stock_threshold: float | None = Field(default=None, ge=0.0)
    is_active: bool | None = None
    description: str | None = None

    @field_validator("sku")
    @classmethod
    def _normalize_sku(cls, value: str | None) -> str | None:
        return value.strip().upper() if value is not None else None

    @field_validator("gst_rate")
    @classmethod
    def _validate_gst_rate(cls, value: float | None) -> float | None:
        if value is not None and float(value) not in VALID_GST_RATES:
            raise ValueError(f"GST rate must be one of {sorted(VALID_GST_RATES)}")
        return float(value) if value is not None else None


class CatalogItemOut(CatalogItemBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime


class FastGridRowUpdate(BaseModel):
    id: int
    purchase_price: float = Field(..., ge=0.0)
    selling_price: float = Field(..., ge=0.0)
    stock_qty: float = Field(..., ge=0.0)
    warranty_months: int = Field(..., ge=0, le=120)


class FastGridBatchUpdateIn(BaseModel):
    rows: list[FastGridRowUpdate] = Field(..., min_length=1)


class BulkCatalogActionIn(BaseModel):
    ids: list[int] = Field(..., min_length=1)
    markup_percent: float | None = Field(default=None, ge=-90.0, le=1000.0)
    gst_rate: float | None = None
    warranty_months: int | None = Field(default=None, ge=0, le=120)
    hsn_sac: str | None = Field(default=None, max_length=20)
    soft_delete: bool = False

    @field_validator("gst_rate")
    @classmethod
    def _validate_gst_rate(cls, value: float | None) -> float | None:
        if value is not None and float(value) not in VALID_GST_RATES:
            raise ValueError(f"GST rate must be one of {sorted(VALID_GST_RATES)}")
        return float(value) if value is not None else None


class QuickRestockIn(BaseModel):
    add_qty: float = Field(..., gt=0.0)
    new_purchase_price: float | None = Field(default=None, ge=0.0)
    new_selling_price: float | None = Field(default=None, ge=0.0)


class BundleItemIn(BaseModel):
    catalog_item_id: int
    quantity: float = Field(default=1.0, gt=0.0)


class BundleItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    catalog_item_id: int
    quantity: float
    item_name: str = ""
    sku: str = ""
    hsn_sac: str = ""
    unit: str = "PCS"
    item_type: str = "part"
    purchase_price: float = 0.0
    selling_price: float = 0.0
    gst_rate: float = 18.0
    stock_qty: float = 0.0
    warranty_months: int = 0


class ProductBundleCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    code: str = Field(default="", max_length=60)
    description: str = ""
    items: list[BundleItemIn] = Field(..., min_length=1)


class ProductBundleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    code: str | None = Field(default=None, max_length=60)
    description: str | None = None
    is_active: bool | None = None
    items: list[BundleItemIn] | None = None


class ProductBundleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    description: str
    is_active: bool
    items: list[BundleItemOut] = Field(default_factory=list)
    buildable_qty: int = 0
    subtotal: float = 0.0
    cost_total: float = 0.0
    estimated_profit: float = 0.0
    created_at: datetime
    updated_at: datetime