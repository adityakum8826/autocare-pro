"""Endpoints: workshop job cards, drop-off claim slips, and 1-click GST invoice conversion."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from backend.core.database import get_db
from backend.models.catalog import CatalogItem
from backend.models.customer import Customer
from backend.models.invoice import Invoice, InvoiceItem, InvoicePayment
from backend.models.job_card import JOB_CARD_STATUSES, JobCard, JobCardItem
from backend.models.vehicle import Vehicle
from backend.routers.settings import get_or_create_settings
from backend.schemas.invoice import InvoiceOut
from backend.schemas.job_card import (
    JobCardConvertToInvoiceIn,
    JobCardCreate,
    JobCardItemOut,
    JobCardOut,
    JobCardStatusUpdateIn,
    JobCardUpdate,
)
from backend.services.gst_calculator import calculate_invoice_totals, detect_inter_state, round2
from backend.services.pdf_generator import generate_job_card_slip_pdf

router = APIRouter(prefix="/job-cards", tags=["Workshop Job Cards"])


def _load_job_card(db: Session, job_card_id: int) -> JobCard:
    stmt = (
        select(JobCard)
        .options(
            selectinload(JobCard.customer),
            selectinload(JobCard.vehicle),
            selectinload(JobCard.items),
            selectinload(JobCard.linked_invoice),
        )
        .where(JobCard.id == job_card_id)
    )
    jc = db.execute(stmt).scalar_one_or_none()
    if not jc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job Card not found.")
    return jc


def _serialize_job_card(jc: JobCard) -> JobCardOut:
    items_total = 0.0
    for item in jc.items:
        line_sub = item.quantity * item.unit_price
        line_with_tax = line_sub * (1.0 + item.gst_rate / 100.0)
        items_total = round2(items_total + line_with_tax)

    return JobCardOut(
        id=jc.id,
        job_card_no=jc.job_card_no,
        customer_id=jc.customer_id,
        vehicle_id=jc.vehicle_id,
        customer_name=jc.customer.name if jc.customer else "",
        customer_phone=jc.customer.phone if jc.customer else "",
        vehicle_reg_no=jc.vehicle.registration_no if jc.vehicle else "",
        vehicle_type=jc.vehicle.vehicle_type if jc.vehicle else "",
        vehicle_make_model=jc.vehicle.make_model if jc.vehicle else "",
        odometer_in=jc.odometer_in,
        fuel_level=jc.fuel_level,
        reported_complaints=jc.reported_complaints,
        mechanic_assigned=jc.mechanic_assigned,
        accessories_received=jc.accessories_received,
        estimated_cost=jc.estimated_cost,
        advance_paid=jc.advance_paid,
        status=jc.status,
        next_service_due_date=jc.next_service_due_date,
        next_service_due_km=jc.next_service_due_km,
        notes=jc.notes,
        linked_invoice_id=jc.linked_invoice_id,
        linked_invoice_no=jc.linked_invoice.invoice_no if jc.linked_invoice else "",
        items=[JobCardItemOut.model_validate(i) for i in jc.items],
        items_estimated_total=items_total,
        created_at=jc.created_at,
        updated_at=jc.updated_at,
    )


@router.get("/statuses")
def list_job_card_statuses() -> dict[str, list[str]]:
    return {"statuses": list(JOB_CARD_STATUSES)}


@router.get("", response_model=list[JobCardOut])
def list_job_cards(
    status_filter: str | None = Query(default=None, alias="status"),
    q: str = Query(default=""),
    vehicle_id: int | None = None,
    customer_id: int | None = None,
    db: Session = Depends(get_db),
) -> list[JobCardOut]:
    stmt = (
        select(JobCard)
        .options(
            selectinload(JobCard.customer),
            selectinload(JobCard.vehicle),
            selectinload(JobCard.items),
            selectinload(JobCard.linked_invoice),
        )
        .order_by(JobCard.created_at.desc())
    )
    if status_filter:
        stmt = stmt.where(JobCard.status == status_filter)
    if vehicle_id is not None:
        stmt = stmt.where(JobCard.vehicle_id == vehicle_id)
    if customer_id is not None:
        stmt = stmt.where(JobCard.customer_id == customer_id)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = (
            stmt.join(Customer, JobCard.customer_id == Customer.id)
            .join(Vehicle, JobCard.vehicle_id == Vehicle.id)
            .where(
                or_(
                    JobCard.job_card_no.ilike(like),
                    JobCard.mechanic_assigned.ilike(like),
                    JobCard.reported_complaints.ilike(like),
                    Customer.name.ilike(like),
                    Customer.phone.ilike(like),
                    Vehicle.registration_no.ilike(like),
                    Vehicle.make_model.ilike(like),
                )
            )
        )

    cards = db.execute(stmt).scalars().all()
    return [_serialize_job_card(jc) for jc in cards]


@router.post("", response_model=JobCardOut, status_code=status.HTTP_201_CREATED)
def create_job_card(payload: JobCardCreate, db: Session = Depends(get_db)) -> JobCardOut:
    customer = db.get(Customer, payload.customer_id)
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")
    vehicle = db.get(Vehicle, payload.vehicle_id)
    if not vehicle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found.")

    settings = get_or_create_settings(db)
    jc_no = f"{settings.job_card_prefix}{settings.job_card_next_number}"
    settings.job_card_next_number += 1

    jc = JobCard(
        job_card_no=jc_no,
        customer_id=payload.customer_id,
        vehicle_id=payload.vehicle_id,
        odometer_in=payload.odometer_in,
        fuel_level=payload.fuel_level,
        reported_complaints=payload.reported_complaints,
        mechanic_assigned=payload.mechanic_assigned,
        accessories_received=payload.accessories_received,
        estimated_cost=payload.estimated_cost,
        advance_paid=payload.advance_paid,
        status=payload.status,
        next_service_due_date=payload.next_service_due_date,
        next_service_due_km=payload.next_service_due_km,
        notes=payload.notes,
    )

    for line in payload.items:
        jc.items.append(JobCardItem(**line.model_dump()))

    # Keep vehicle's odometer & upcoming service schedule synced
    if payload.odometer_in > (vehicle.last_odometer_km or 0):
        vehicle.last_odometer_km = payload.odometer_in
    if payload.next_service_due_date is not None:
        vehicle.next_service_due_date = payload.next_service_due_date
    if payload.next_service_due_km is not None:
        vehicle.next_service_due_km = payload.next_service_due_km

    db.add(jc)
    db.commit()
    loaded = _load_job_card(db, jc.id)
    return _serialize_job_card(loaded)


@router.get("/{job_card_id}", response_model=JobCardOut)
def get_job_card(job_card_id: int, db: Session = Depends(get_db)) -> JobCardOut:
    return _serialize_job_card(_load_job_card(db, job_card_id))


@router.put("/{job_card_id}", response_model=JobCardOut)
def update_job_card(
    job_card_id: int,
    payload: JobCardUpdate,
    db: Session = Depends(get_db),
) -> JobCardOut:
    jc = _load_job_card(db, job_card_id)
    updates = payload.model_dump(exclude_unset=True)
    items_data = updates.pop("items", None)

    for field, value in updates.items():
        setattr(jc, field, value)

    if items_data is not None:
        jc.items.clear()
        for line in items_data:
            jc.items.append(JobCardItem(**line))

    if jc.vehicle:
        if jc.odometer_in > (jc.vehicle.last_odometer_km or 0):
            jc.vehicle.last_odometer_km = jc.odometer_in
        if jc.next_service_due_date is not None:
            jc.vehicle.next_service_due_date = jc.next_service_due_date
        if jc.next_service_due_km is not None:
            jc.vehicle.next_service_due_km = jc.next_service_due_km

    db.commit()
    return _serialize_job_card(_load_job_card(db, job_card_id))


@router.patch("/{job_card_id}/status", response_model=JobCardOut)
def update_job_card_status(
    job_card_id: int,
    payload: JobCardStatusUpdateIn,
    db: Session = Depends(get_db),
) -> JobCardOut:
    jc = _load_job_card(db, job_card_id)
    jc.status = payload.status
    db.commit()
    return _serialize_job_card(_load_job_card(db, job_card_id))


@router.delete("/{job_card_id}")
def delete_job_card(job_card_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    jc = db.get(JobCard, job_card_id)
    if not jc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job Card not found.")
    if jc.linked_invoice_id is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete a Job Card that is already linked to a Tax Invoice.",
        )
    db.delete(jc)
    db.commit()
    return {"status": "deleted"}


@router.get("/{job_card_id}/claim-slip.pdf")
def download_claim_slip_pdf(
    job_card_id: int,
    thermal: bool = Query(default=False, description="True for 80mm thermal slip, False for A4"),
    db: Session = Depends(get_db),
) -> Response:
    jc = _load_job_card(db, job_card_id)
    settings = get_or_create_settings(db)
    pdf_bytes = generate_job_card_slip_pdf(jc, settings, thermal=thermal)
    suffix = "80mm" if thermal else "A4"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{jc.job_card_no}_ClaimSlip_{suffix}.pdf"'},
    )


@router.post("/{job_card_id}/convert-to-invoice", response_model=InvoiceOut)
def convert_job_card_to_invoice(
    job_card_id: int,
    payload: JobCardConvertToInvoiceIn,
    db: Session = Depends(get_db),
) -> InvoiceOut:
    """1-click conversion from Job Card to finalized GST Tax Invoice, carrying advance_paid forward."""
    jc = _load_job_card(db, job_card_id)
    if jc.linked_invoice_id is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This Job Card has already been converted to an invoice.",
        )

    settings = get_or_create_settings(db)
    customer = jc.customer
    vehicle = jc.vehicle

    raw_items: list[dict] = []
    for line in jc.items:
        purchase_cost = 0.0
        if line.catalog_item_id:
            cat = db.get(CatalogItem, line.catalog_item_id)
            if cat:
                purchase_cost = float(cat.purchase_price or 0.0)
                if cat.item_type == "part":
                    cat.stock_qty = round2(max(cat.stock_qty - line.quantity, 0.0))
        raw_items.append(
            {
                "catalog_item_id": line.catalog_item_id,
                "item_name": line.item_name,
                "sku": line.sku,
                "hsn_sac": line.hsn_sac or "998729",
                "unit": line.unit or "PCS",
                "quantity": line.quantity,
                "purchase_price_snapshot": purchase_cost,
                "unit_price": line.unit_price,
                "discount_percent": 0.0,
                "gst_rate": line.gst_rate,
                "serial_no": line.serial_no,
                "warranty_months": line.warranty_months,
            }
        )

    if not raw_items:
        if jc.estimated_cost > 0:
            raw_items.append(
                {
                    "catalog_item_id": None,
                    "item_name": f"Workshop Service & Repair ({jc.job_card_no})",
                    "sku": "",
                    "hsn_sac": "998729",
                    "unit": "UNT",
                    "quantity": 1.0,
                    "purchase_price_snapshot": 0.0,
                    "unit_price": jc.estimated_cost,
                    "discount_percent": 0.0,
                    "gst_rate": settings.default_gst_rate,
                    "serial_no": "",
                    "warranty_months": 0,
                }
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Add at least one spare part/labour item or an estimated cost before converting to an invoice.",
            )

    is_inter, pos_code = detect_inter_state(
        business_gstin=settings.gstin,
        business_state_code=settings.state_code,
        customer_gstin=customer.gstin if customer else "",
        customer_state_code=customer.state_code if customer else "",
    )
    calc = calculate_invoice_totals(
        items=raw_items,
        is_inter_state=is_inter,
        invoice_discount=payload.discount_amount,
    )

    invoice_no = f"{settings.invoice_prefix}{settings.invoice_next_number}"
    settings.invoice_next_number += 1

    grand_total = calc["grand_total"]
    advance = round2(min(max(jc.advance_paid or 0.0, 0.0), grand_total))
    balance_due = round2(max(grand_total - advance, 0.0))
    inv_status = "paid" if balance_due <= 0.005 else ("partial" if advance > 0 else "unpaid")

    invoice = Invoice(
        invoice_no=invoice_no,
        doc_type="tax_invoice",
        status=inv_status,
        issue_date=payload.issue_date or date.today(),
        due_date=payload.due_date,
        customer_id=customer.id if customer else None,
        vehicle_id=vehicle.id if vehicle else None,
        source_job_card_no=jc.job_card_no,
        customer_name=customer.name if customer else "Walk-In Customer",
        customer_phone=customer.phone if customer else "",
        customer_email=customer.email if customer else "",
        customer_gstin=customer.gstin if customer else "",
        customer_address=customer.billing_address if customer else "",
        customer_state_code=customer.state_code if customer else "",
        vehicle_reg_no=vehicle.registration_no if vehicle else "",
        vehicle_make_model=vehicle.make_model if vehicle else "",
        odometer_km=jc.odometer_in,
        place_of_supply_code=pos_code,
        is_inter_state=is_inter,
        subtotal=calc["subtotal"],
        discount_amount=calc["discount_amount"],
        taxable_amount=calc["taxable_amount"],
        cgst_amount=calc["cgst_amount"],
        sgst_amount=calc["sgst_amount"],
        igst_amount=calc["igst_amount"],
        round_off=calc["round_off"],
        grand_total=grand_total,
        amount_paid=advance,
        balance_due=balance_due,
        notes=payload.notes or jc.notes,
        terms=payload.terms or settings.invoice_terms,
    )

    for line in calc["items"]:
        invoice.items.append(InvoiceItem(**line))

    if advance > 0:
        invoice.payments.append(
            InvoicePayment(
                amount=advance,
                payment_method="Advance Adjusted",
                reference_no=jc.job_card_no,
                notes=f"Advance carried forward from {jc.job_card_no}",
            )
        )

    db.add(invoice)
    db.flush()

    jc.linked_invoice_id = invoice.id
    if payload.mark_delivered:
        jc.status = "Delivered"

    db.commit()

    loaded_inv = db.execute(
        select(Invoice)
        .options(
            selectinload(Invoice.items),
            selectinload(Invoice.payments),
            selectinload(Invoice.notes_linked),
        )
        .where(Invoice.id == invoice.id)
    ).scalar_one()
    return InvoiceOut.model_validate(loaded_inv)