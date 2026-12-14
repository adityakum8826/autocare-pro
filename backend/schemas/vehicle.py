"""Pydantic schemas for vehicles and instant number-plate lookup."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class VehicleBase(BaseModel):
    customer_id: int
    registration_no: str = Field(..., min_length=3, max_length=30)
    vehicle_type: str = Field(default="Bike", max_length=30)  # Bike | Scooter | Car | Commercial
    make_model: str = Field(default="", max_length=150)
    fuel_type: str = Field(default="Petrol", max_length=30)
    color: str = Field(default="", max_length=50)
    chassis_no: str = Field(default="", max_length=60)
    engine_no: str = Field(default="", max_length=60)
    last_odometer_km: int = Field(default=0, ge=0)
    next_service_due_date: date | None = None
    next_service_due_km: int | None = Field(default=None, ge=0)
    notes: str = ""
    is_active: bool = True

    @field_validator("registration_no")
    @classmethod
    def _normalize_reg_no(cls, value: str) -> str:
        return " ".join(value.strip().upper().split())


class VehicleCreate(VehicleBase):
    pass


class VehicleUpdate(BaseModel):
    customer_id: int | None = None
    registration_no: str | None = Field(default=None, min_length=3, max_length=30)
    vehicle_type: str | None = Field(default=None, max_length=30)
    make_model: str | None = Field(default=None, max_length=150)
    fuel_type: str | None = Field(default=None, max_length=30)
    color: str | None = Field(default=None, max_length=50)
    chassis_no: str | None = Field(default=None, max_length=60)
    engine_no: str | None = Field(default=None, max_length=60)
    last_odometer_km: int | None = Field(default=None, ge=0)
    next_service_due_date: date | None = None
    next_service_due_km: int | None = Field(default=None, ge=0)
    notes: str | None = None
    is_active: bool | None = None

    @field_validator("registration_no")
    @classmethod
    def _normalize_reg_no(cls, value: str | None) -> str | None:
        return " ".join(value.strip().upper().split()) if value is not None else None


class VehicleOut(VehicleBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    customer_name: str = ""
    customer_phone: str = ""
    created_at: datetime
    updated_at: datetime