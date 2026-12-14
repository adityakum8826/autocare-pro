"""Endpoints: vehicle CRUD and instant number-plate lookup."""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from backend.core.database import get_db
from backend.models.customer import Customer
from backend.models.vehicle import Vehicle
from backend.schemas.vehicle import VehicleCreate, VehicleOut, VehicleUpdate

router = APIRouter(prefix="/vehicles", tags=["Vehicles"])


def _compact_plate(reg_no: str) -> str:
    return "".join(ch for ch in (reg_no or "").upper() if ch.isalnum())


def _serialize_vehicle(vehicle: Vehicle) -> VehicleOut:
    return VehicleOut(
        id=vehicle.id,
        customer_id=vehicle.customer_id,
        registration_no=vehicle.registration_no,
        vehicle_type=vehicle.vehicle_type,
        make_model=vehicle.make_model,
        fuel_type=vehicle.fuel_type,
        color=vehicle.color,
        chassis_no=vehicle.chassis_no,
        engine_no=vehicle.engine_no,
        last_odometer_km=vehicle.last_odometer_km,
        next_service_due_date=vehicle.next_service_due_date,
        next_service_due_km=vehicle.next_service_due_km,
        notes=vehicle.notes,
        is_active=vehicle.is_active,
        customer_name=vehicle.customer.name if vehicle.customer else "",
        customer_phone=vehicle.customer.phone if vehicle.customer else "",
        created_at=vehicle.created_at,
        updated_at=vehicle.updated_at,
    )


@router.get("", response_model=list[VehicleOut])
def list_vehicles(
    q: str = Query(default="", description="Search registration no, model, or customer"),
    customer_id: int | None = None,
    service_due_only: bool = False,
    include_inactive: bool = False,
    db: Session = Depends(get_db),
) -> list[VehicleOut]:
    stmt = (
        select(Vehicle)
        .options(selectinload(Vehicle.customer))
        .order_by(Vehicle.updated_at.desc())
    )
    if not include_inactive:
        stmt = stmt.where(Vehicle.is_active.is_(True))
    if customer_id is not None:
        stmt = stmt.where(Vehicle.customer_id == customer_id)
    if service_due_only:
        cutoff = date.today() + timedelta(days=7)
        stmt = stmt.where(
            Vehicle.next_service_due_date.is_not(None),
            Vehicle.next_service_due_date <= cutoff,
        )
    if q.strip():
        like = f"%{q.strip()}%"
        compact = f"%{_compact_plate(q)}%"
        stmt = stmt.join(Customer, Vehicle.customer_id == Customer.id).where(
            or_(
                Vehicle.registration_no.ilike(like),
                func.replace(Vehicle.registration_no, " ", "").ilike(compact),
                Vehicle.make_model.ilike(like),
                Customer.name.ilike(like),
                Customer.phone.ilike(like),
            )
        )

    vehicles = db.execute(stmt).scalars().all()
    return [_serialize_vehicle(v) for v in vehicles]


@router.get("/lookup/{registration_no}", response_model=VehicleOut)
def lookup_vehicle_by_plate(registration_no: str, db: Session = Depends(get_db)) -> VehicleOut:
    """Instant customer & vehicle lookup by number plate (ignores spacing/case)."""
    compact = _compact_plate(registration_no)
    if not compact:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter a valid registration number.")

    stmt = (
        select(Vehicle)
        .options(selectinload(Vehicle.customer))
        .where(
            func.replace(func.upper(Vehicle.registration_no), " ", "") == compact,
            Vehicle.is_active.is_(True),
        )
    )
    vehicle = db.execute(stmt).scalar_one_or_none()
    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No registered vehicle found for '{registration_no}'.",
        )
    return _serialize_vehicle(vehicle)


@router.post("", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def create_vehicle(payload: VehicleCreate, db: Session = Depends(get_db)) -> VehicleOut:
    customer = db.get(Customer, payload.customer_id)
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")

    compact = _compact_plate(payload.registration_no)
    existing = db.execute(
        select(Vehicle).where(func.replace(func.upper(Vehicle.registration_no), " ", "") == compact)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Vehicle '{existing.registration_no}' is already registered.",
        )

    vehicle = Vehicle(**payload.model_dump())
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    vehicle = db.execute(
        select(Vehicle).options(selectinload(Vehicle.customer)).where(Vehicle.id == vehicle.id)
    ).scalar_one()
    return _serialize_vehicle(vehicle)


@router.get("/{vehicle_id}", response_model=VehicleOut)
def get_vehicle(vehicle_id: int, db: Session = Depends(get_db)) -> VehicleOut:
    vehicle = db.execute(
        select(Vehicle).options(selectinload(Vehicle.customer)).where(Vehicle.id == vehicle_id)
    ).scalar_one_or_none()
    if not vehicle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found.")
    return _serialize_vehicle(vehicle)


@router.put("/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(
    vehicle_id: int,
    payload: VehicleUpdate,
    db: Session = Depends(get_db),
) -> VehicleOut:
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "customer_id" in updates and updates["customer_id"] is not None:
        if not db.get(Customer, updates["customer_id"]):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")

    if "registration_no" in updates and updates["registration_no"]:
        compact = _compact_plate(updates["registration_no"])
        dup = db.execute(
            select(Vehicle).where(
                func.replace(func.upper(Vehicle.registration_no), " ", "") == compact,
                Vehicle.id != vehicle_id,
            )
        ).scalar_one_or_none()
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Registration number '{updates['registration_no']}' already belongs to another vehicle.",
            )

    for field, value in updates.items():
        setattr(vehicle, field, value)

    db.commit()
    loaded = db.execute(
        select(Vehicle).options(selectinload(Vehicle.customer)).where(Vehicle.id == vehicle_id)
    ).scalar_one()
    return _serialize_vehicle(loaded)


@router.delete("/{vehicle_id}")
def delete_vehicle(vehicle_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found.")
    vehicle.is_active = False
    db.commit()
    return {"status": "deactivated"}