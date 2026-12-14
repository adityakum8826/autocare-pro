"""Endpoints: Tax Invoices, Quotations, Credit/Debit Notes, Payments, QR, PDF (Color & B/W), Word & Email."""

from __future__ import annotations

from datetime import date
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from backend.core.database import get_db
from backend.models.catalog import CatalogItem
from backend.models.customer import Customer
from backend.models.invoice import CreditDebitNote, Invoice, InvoiceItem, InvoicePayment
from backend.models.vehicle import Vehicle
from backend.routers.settings import get_or_create_settings
from backend.schemas.invoice import (
    CreditDebitNoteCreate,
    CreditDebitNoteOut,
    EmailInvoiceIn,
    InvoiceCreate,
    InvoiceItemOut,
    InvoiceOut,
    InvoicePaymentIn,
    InvoicePaymentOut,
    InvoiceUpdate,
    PaymentQROut,
    PaymentQRRequestIn,
)
from backend.services.docx_generator import generate_invoice_docx
from backend.services.email_service import send_invoice_email
from backend.services.gst_calculator import (
    calculate_invoice_totals,
    calculate_tax_split,
    detect_inter_state,
    round2,
)
from backend.services.payment_qr import (
    create_razorpay_dynamic_qr,
    create_upi_payment_qr,
    poll_razorpay_qr_status,
)
from backend.services.pdf_generator import generate_invoice_pdf, generate_thermal_receipt_pdf

router = APIRouter(prefix="/invoices", tags=["Invoices, Quotations & Notes"])


def _load_invoice(db: Session, invoice_id: int) -> Invoice:
    stmt = (
        select(Invoice)
        .options(
            selectinload(Invoice.items),
            selectinload(Invoice.payments),
            selectinload(Invoice.notes_linked),
        )
        .where(Invoice.id == invoice_id)
    )
    inv = db.execute(stmt).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found.")
    return inv


def _serialize_note(note: CreditDebitNote, invoice: Invoice | None = None) -> CreditDebitNoteOut:
    orig = invoice or note.original_invoice
    return CreditDebitNoteOut(
        id=note.id,
        note_no=note.note_no,
        note_type=note.note_type,
        original_invoice_id=note.original_invoice_id,
        original_invoice_no=orig.invoice_no if orig else "",
        customer_name=orig.customer_name if orig else "",
        issue_date=note.issue_date,
        reason=note.reason,
        taxable_amount=note.taxable_amount,
        gst_rate=note.gst_rate,
        cgst_amount=note.cgst_amount,
        sgst_amount=note.sgst_amount,
        igst_amount=note.igst_amount,
        grand_total=note.grand_total,
        created_at=note.created_at,
    )


def _serialize_invoice(inv: Invoice) -> InvoiceOut:
    return InvoiceOut(
        id=inv.id,
        invoice_no=inv.invoice_no,
        doc_type=inv.doc_type,
        status=inv.status,
        issue_date=inv.issue_date,
        due_date=inv.due_date,
        customer_id=inv.customer_id,
        vehicle_id=inv.vehicle_id,
        source_job_card_no=inv.source_job_card_no,
        converted_to_invoice_id=inv.converted_to_invoice_id,
        customer_name=inv.customer_name,
        customer_phone=inv.customer_phone,
        customer_email=inv.customer_email,
        customer_gstin=inv.customer_gstin,
        customer_address=inv.customer_address,
        customer_state_code=inv.customer_state_code,
        vehicle_reg_no=inv.vehicle_reg_no,
        vehicle_make_model=inv.vehicle_make_model,
        odometer_km=inv.odometer_km,
        place_of_supply_code=inv.place_of_supply_code,
        is_inter_state=inv.is_inter_state,
        tax_inclusive=bool(getattr(inv, "tax_inclusive", False)),
        color_mode=getattr(inv, "color_mode", "color") or "color",
        subtotal=inv.subtotal,
        discount_amount=inv.discount_amount,
        taxable_amount=inv.taxable_amount,
        cgst_amount=inv.cgst_amount,
        sgst_amount=inv.sgst_amount,
        igst_amount=inv.igst_amount,
        round_off=inv.round_off,
        grand_total=inv.grand_total,
        amount_paid=inv.amount_paid,
        balance_due=inv.balance_due,
        notes=inv.notes,
        terms=inv.terms,
        created_at=inv.created_at,
        updated_at=inv.updated_at,
        items=[InvoiceItemOut.model_validate(i) for i in inv.items],
        payments=[InvoicePaymentOut.model_validate(p) for p in inv.payments],
        notes_linked=[_serialize_note(n, inv) for n in inv.notes_linked],
    )


def _recalculate_payment_status(inv: Invoice) -> None:
    if inv.doc_type == "quotation" or inv.status == "cancelled":
        return
    paid = round2(sum(p.amount for p in inv.payments))
    inv.amount_paid = paid
    inv.balance_due = round2(max(inv.grand_total - paid, 0.0))
    if inv.balance_due <= 0.005:
        inv.status = "paid"
    elif paid > 0:
        inv.status = "partial"
    else:
        inv.status = "unpaid"


def _adjust_stock_for_items(db: Session, items: list[dict], deduct: bool) -> list[dict]:
    """Attach purchase_price_snapshot and adjust stock for spare parts (not labour/services)."""
    enriched: list[dict] = []
    for raw in items:
        item_copy = dict(raw)
        cost_snapshot = float(item_copy.get("purchase_price_snapshot", 0.0) or 0.0)
        cat_id = item_copy.get("catalog_item_id")
        if cat_id:
            cat = db.get(CatalogItem, cat_id)
            if cat:
                cost_snapshot = float(cat.purchase_price or 0.0)
                if deduct and cat.item_type == "part":
                    cat.stock_qty = round2(max(cat.stock_qty - float(item_copy.get("quantity", 0.0)), 0.0))
        item_copy["purchase_price_snapshot"] = cost_snapshot
        enriched.append(item_copy)
    return enriched


def _restore_stock_for_invoice(db: Session, inv: Invoice) -> None:
    if inv.doc_type != "tax_invoice":
        return
    for line in inv.items:
        if line.catalog_item_id:
            cat = db.get(CatalogItem, line.catalog_item_id)
            if cat and cat.item_type == "part":
                cat.stock_qty = round2(cat.stock_qty + line.quantity)


@router.get("", response_model=list[InvoiceOut])
def list_invoices(
    doc_type: str | None = Query(default=None, pattern="^(tax_invoice|quotation)$"),
    status_filter: str | None = Query(default=None, alias="status"),
    customer_id: int | None = None,
    vehicle_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: str = Query(default=""),
    db: Session = Depends(get_db),
) -> list[InvoiceOut]:
    stmt = (
        select(Invoice)
        .options(
            selectinload(Invoice.items),
            selectinload(Invoice.payments),
            selectinload(Invoice.notes_linked),
        )
        .order_by(Invoice.issue_date.desc(), Invoice.id.desc())
    )
    if doc_type:
        stmt = stmt.where(Invoice.doc_type == doc_type)
    if status_filter:
        stmt = stmt.where(Invoice.status == status_filter)
    if customer_id is not None:
        stmt = stmt.where(Invoice.customer_id == customer_id)
    if vehicle_id is not None:
        stmt = stmt.where(Invoice.vehicle_id == vehicle_id)
    if date_from:
        stmt = stmt.where(Invoice.issue_date >= date_from)
    if date_to:
        stmt = stmt.where(Invoice.issue_date <= date_to)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Invoice.invoice_no.ilike(like),
                Invoice.customer_name.ilike(like),
                Invoice.customer_phone.ilike(like),
                Invoice.vehicle_reg_no.ilike(like),
                Invoice.source_job_card_no.ilike(like),
            )
        )

    invoices = db.execute(stmt).scalars().all()
    return [_serialize_invoice(inv) for inv in invoices]


@router.post("", response_model=InvoiceOut, status_code=status.HTTP_201_CREATED)
def create_invoice(payload: InvoiceCreate, db: Session = Depends(get_db)) -> InvoiceOut:
    settings = get_or_create_settings(db)
    customer = db.get(Customer, payload.customer_id) if payload.customer_id else None
    vehicle = db.get(Vehicle, payload.vehicle_id) if payload.vehicle_id else None

    cust_name = (payload.customer_name or (customer.name if customer else "")).strip()
    if not cust_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select a customer or enter a walk-in customer name.",
        )

    cust_phone = payload.customer_phone or (customer.phone if customer else "")
    cust_email = payload.customer_email or (customer.email if customer else "")
    cust_gstin = (payload.customer_gstin or (customer.gstin if customer else "")).strip().upper()
    cust_addr = payload.customer_address or (customer.billing_address if customer else "")
    cust_state = payload.customer_state_code or (customer.state_code if customer else "")

    veh_reg = payload.vehicle_reg_no or (vehicle.registration_no if vehicle else "")
    veh_model = payload.vehicle_make_model or (vehicle.make_model if vehicle else "")
    odo_km = payload.odometer_km if payload.odometer_km is not None else (vehicle.last_odometer_km if vehicle else None)

    is_inter, pos_code = detect_inter_state(
        business_gstin=settings.gstin,
        business_state_code=settings.state_code,
        customer_gstin=cust_gstin,
        customer_state_code=cust_state,
    )

    should_deduct_stock = payload.doc_type == "tax_invoice"
    raw_items = _adjust_stock_for_items(
        db=db,
        items=[i.model_dump() for i in payload.items],
        deduct=should_deduct_stock,
    )
    calc = calculate_invoice_totals(
        items=raw_items,
        is_inter_state=is_inter,
        invoice_discount=payload.discount_amount,
        tax_inclusive=payload.tax_inclusive,
    )

    if payload.doc_type == "quotation":
        doc_no = f"{settings.quotation_prefix}{settings.quotation_next_number}"
        settings.quotation_next_number += 1
        init_status = "draft"
    else:
        doc_no = f"{settings.invoice_prefix}{settings.invoice_next_number}"
        settings.invoice_next_number += 1
        init_status = "unpaid"

    invoice = Invoice(
        invoice_no=doc_no,
        doc_type=payload.doc_type,
        status=init_status,
        issue_date=payload.issue_date or date.today(),
        due_date=payload.due_date,
        customer_id=customer.id if customer else None,
        vehicle_id=vehicle.id if vehicle else None,
        source_job_card_no=payload.source_job_card_no,
        customer_name=cust_name,
        customer_phone=cust_phone,
        customer_email=cust_email,
        customer_gstin=cust_gstin,
        customer_address=cust_addr,
        customer_state_code=cust_state,
        vehicle_reg_no=veh_reg,
        vehicle_make_model=veh_model,
        odometer_km=odo_km,
        place_of_supply_code=pos_code,
        is_inter_state=is_inter,
        tax_inclusive=payload.tax_inclusive,
        color_mode=payload.color_mode,
        subtotal=calc["subtotal"],
        discount_amount=calc["discount_amount"],
        taxable_amount=calc["taxable_amount"],
        cgst_amount=calc["cgst_amount"],
        sgst_amount=calc["sgst_amount"],
        igst_amount=calc["igst_amount"],
        round_off=calc["round_off"],
        grand_total=calc["grand_total"],
        amount_paid=0.0,
        balance_due=calc["grand_total"] if payload.doc_type == "tax_invoice" else 0.0,
        notes=payload.notes,
        terms=payload.terms or settings.invoice_terms,
    )

    for line in calc["items"]:
        invoice.items.append(InvoiceItem(**line))

    if payload.doc_type == "tax_invoice":
        for pmt in payload.initial_payments:
            invoice.payments.append(InvoicePayment(**pmt.model_dump()))
        _recalculate_payment_status(invoice)

    if vehicle and odo_km is not None and odo_km > (vehicle.last_odometer_km or 0):
        vehicle.last_odometer_km = odo_km

    db.add(invoice)
    db.commit()
    return _serialize_invoice(_load_invoice(db, invoice.id))


# --- Credit / Debit Notes ---


@router.get("/notes", response_model=list[CreditDebitNoteOut])
def list_credit_debit_notes(
    note_type: str | None = Query(default=None, pattern="^(credit_note|debit_note)$"),
    db: Session = Depends(get_db),
) -> list[CreditDebitNoteOut]:
    stmt = (
        select(CreditDebitNote)
        .options(selectinload(CreditDebitNote.original_invoice))
        .order_by(CreditDebitNote.issue_date.desc(), CreditDebitNote.id.desc())
    )
    if note_type:
        stmt = stmt.where(CreditDebitNote.note_type == note_type)
    notes = db.execute(stmt).scalars().all()
    return [_serialize_note(n) for n in notes]


@router.post("/notes", response_model=CreditDebitNoteOut, status_code=status.HTTP_201_CREATED)
def create_credit_debit_note(
    payload: CreditDebitNoteCreate,
    db: Session = Depends(get_db),
) -> CreditDebitNoteOut:
    orig = _load_invoice(db, payload.original_invoice_id)
    if orig.doc_type != "tax_invoice":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Credit/Debit Notes can only be linked to a Tax Invoice.",
        )

    settings = get_or_create_settings(db)
    if payload.note_type == "credit_note":
        note_no = f"{settings.credit_note_prefix}{settings.credit_note_next_number}"
        settings.credit_note_next_number += 1
    else:
        note_no = f"{settings.debit_note_prefix}{settings.debit_note_next_number}"
        settings.debit_note_next_number += 1

    split = calculate_tax_split(
        taxable_amount=payload.taxable_amount,
        gst_rate=payload.gst_rate,
        is_inter_state=orig.is_inter_state,
    )

    note = CreditDebitNote(
        note_no=note_no,
        note_type=payload.note_type,
        original_invoice_id=orig.id,
        issue_date=payload.issue_date or date.today(),
        reason=payload.reason.strip(),
        taxable_amount=split["taxable_value"],
        gst_rate=payload.gst_rate,
        cgst_amount=split["cgst_amount"],
        sgst_amount=split["sgst_amount"],
        igst_amount=split["igst_amount"],
        grand_total=split["grand_total"],
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return _serialize_note(note, orig)


@router.delete("/notes/{note_id}")
def delete_credit_debit_note(note_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    note = db.get(CreditDebitNote, note_id)
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found.")
    db.delete(note)
    db.commit()
    return {"status": "deleted"}


# --- Single Invoice Operations ---


@router.get("/{invoice_id}", response_model=InvoiceOut)
def get_invoice(invoice_id: int, db: Session = Depends(get_db)) -> InvoiceOut:
    return _serialize_invoice(_load_invoice(db, invoice_id))


@router.put("/{invoice_id}", response_model=InvoiceOut)
def update_invoice(
    invoice_id: int,
    payload: InvoiceUpdate,
    db: Session = Depends(get_db),
) -> InvoiceOut:
    inv = _load_invoice(db, invoice_id)
    if inv.status == "cancelled":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot edit a cancelled invoice.")

    settings = get_or_create_settings(db)
    updates = payload.model_dump(exclude_unset=True)
    items_in = updates.pop("items", None)

    for field, value in updates.items():
        if value is not None:
            setattr(inv, field, value)

    if items_in is not None:
        if inv.doc_type == "tax_invoice":
            _restore_stock_for_invoice(db, inv)

        is_inter, pos_code = detect_inter_state(
            business_gstin=settings.gstin,
            business_state_code=settings.state_code,
            customer_gstin=inv.customer_gstin,
            customer_state_code=inv.customer_state_code,
        )
        inv.is_inter_state = is_inter
        inv.place_of_supply_code = pos_code

        raw_items = _adjust_stock_for_items(
            db=db,
            items=items_in,
            deduct=(inv.doc_type == "tax_invoice"),
        )
        calc = calculate_invoice_totals(
            items=raw_items,
            is_inter_state=is_inter,
            invoice_discount=inv.discount_amount,
            tax_inclusive=inv.tax_inclusive,
        )
        inv.subtotal = calc["subtotal"]
        inv.discount_amount = calc["discount_amount"]
        inv.taxable_amount = calc["taxable_amount"]
        inv.cgst_amount = calc["cgst_amount"]
        inv.sgst_amount = calc["sgst_amount"]
        inv.igst_amount = calc["igst_amount"]
        inv.round_off = calc["round_off"]
        inv.grand_total = calc["grand_total"]

        inv.items.clear()
        for line in calc["items"]:
            inv.items.append(InvoiceItem(**line))

        _recalculate_payment_status(inv)

    db.commit()
    return _serialize_invoice(_load_invoice(db, invoice_id))


@router.post("/{invoice_id}/convert", response_model=InvoiceOut)
def convert_quotation_to_invoice(invoice_id: int, db: Session = Depends(get_db)) -> InvoiceOut:
    """1-click conversion of a non-deducting Quotation/Estimate into a finalized GST Tax Invoice."""
    quote_doc = _load_invoice(db, invoice_id)
    if quote_doc.doc_type != "quotation":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only Quotations can be converted to Tax Invoices.",
        )
    if quote_doc.converted_to_invoice_id is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This quotation has already been converted.",
        )

    settings = get_or_create_settings(db)
    new_no = f"{settings.invoice_prefix}{settings.invoice_next_number}"
    settings.invoice_next_number += 1

    raw_items = [
        {
            "catalog_item_id": line.catalog_item_id,
            "item_name": line.item_name,
            "sku": line.sku,
            "hsn_sac": line.hsn_sac,
            "unit": line.unit,
            "quantity": line.quantity,
            "unit_price": line.unit_price,
            "discount_percent": line.discount_percent,
            "gst_rate": line.gst_rate,
            "serial_no": line.serial_no,
            "warranty_months": line.warranty_months,
        }
        for line in quote_doc.items
    ]
    enriched = _adjust_stock_for_items(db, raw_items, deduct=True)
    calc = calculate_invoice_totals(
        items=enriched,
        is_inter_state=quote_doc.is_inter_state,
        invoice_discount=quote_doc.discount_amount,
        tax_inclusive=quote_doc.tax_inclusive,
    )

    new_inv = Invoice(
        invoice_no=new_no,
        doc_type="tax_invoice",
        status="unpaid",
        issue_date=date.today(),
        due_date=quote_doc.due_date,
        customer_id=quote_doc.customer_id,
        vehicle_id=quote_doc.vehicle_id,
        source_job_card_no=quote_doc.source_job_card_no,
        customer_name=quote_doc.customer_name,
        customer_phone=quote_doc.customer_phone,
        customer_email=quote_doc.customer_email,
        customer_gstin=quote_doc.customer_gstin,
        customer_address=quote_doc.customer_address,
        customer_state_code=quote_doc.customer_state_code,
        vehicle_reg_no=quote_doc.vehicle_reg_no,
        vehicle_make_model=quote_doc.vehicle_make_model,
        odometer_km=quote_doc.odometer_km,
        place_of_supply_code=quote_doc.place_of_supply_code,
        is_inter_state=quote_doc.is_inter_state,
        tax_inclusive=quote_doc.tax_inclusive,
        color_mode=quote_doc.color_mode,
        subtotal=calc["subtotal"],
        discount_amount=calc["discount_amount"],
        taxable_amount=calc["taxable_amount"],
        cgst_amount=calc["cgst_amount"],
        sgst_amount=calc["sgst_amount"],
        igst_amount=calc["igst_amount"],
        round_off=calc["round_off"],
        grand_total=calc["grand_total"],
        amount_paid=0.0,
        balance_due=calc["grand_total"],
        notes=quote_doc.notes,
        terms=quote_doc.terms,
    )
    for line in calc["items"]:
        new_inv.items.append(InvoiceItem(**line))

    db.add(new_inv)
    db.flush()

    quote_doc.status = "converted"
    quote_doc.converted_to_invoice_id = new_inv.id
    db.commit()

    return _serialize_invoice(_load_invoice(db, new_inv.id))


@router.post("/{invoice_id}/cancel", response_model=InvoiceOut)
def cancel_invoice(invoice_id: int, db: Session = Depends(get_db)) -> InvoiceOut:
    """Cancel an invoice and restore deducted spare parts back into inventory."""
    inv = _load_invoice(db, invoice_id)
    if inv.status == "cancelled":
        return _serialize_invoice(inv)

    _restore_stock_for_invoice(db, inv)
    inv.status = "cancelled"
    inv.balance_due = 0.0
    db.commit()
    return _serialize_invoice(_load_invoice(db, invoice_id))


@router.post("/{invoice_id}/payments", response_model=InvoiceOut)
def record_payment(
    invoice_id: int,
    payload: InvoicePaymentIn,
    db: Session = Depends(get_db),
) -> InvoiceOut:
    """Record a full, partial, or split payment (Cash, UPI, Bank Transfer, Card)."""
    inv = _load_invoice(db, invoice_id)
    if inv.doc_type != "tax_invoice":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payments can only be logged against Tax Invoices.",
        )
    if inv.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot log payment on a cancelled invoice.",
        )

    inv.payments.append(InvoicePayment(**payload.model_dump()))
    _recalculate_payment_status(inv)
    db.commit()
    return _serialize_invoice(_load_invoice(db, invoice_id))


@router.delete("/{invoice_id}/payments/{payment_id}", response_model=InvoiceOut)
def delete_payment(
    invoice_id: int,
    payment_id: int,
    db: Session = Depends(get_db),
) -> InvoiceOut:
    inv = _load_invoice(db, invoice_id)
    target = next((p for p in inv.payments if p.id == payment_id), None)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment record not found.")

    inv.payments.remove(target)
    db.delete(target)
    _recalculate_payment_status(inv)
    db.commit()
    return _serialize_invoice(_load_invoice(db, invoice_id))


# --- On-Screen Payment QR Popup & Razorpay Auto-Poll ---


@router.post("/{invoice_id}/payment-qr", response_model=PaymentQROut)
def generate_payment_qr(
    invoice_id: int,
    payload: PaymentQRRequestIn,
    db: Session = Depends(get_db),
) -> PaymentQROut:
    """Generate a separate on-screen UPI or Razorpay Dynamic QR popup (never printed inside PDF)."""
    inv = _load_invoice(db, invoice_id)
    settings = get_or_create_settings(db)
    due = payload.amount if payload.amount is not None else (inv.balance_due if inv.balance_due > 0 else inv.grand_total)
    if due <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invoice has no pending balance.")

    try:
        if payload.provider == "razorpay":
            result = create_razorpay_dynamic_qr(
                settings=settings,
                invoice_id=inv.id,
                invoice_no=inv.invoice_no,
                customer_name=inv.customer_name,
                amount=due,
            )
        else:
            result = create_upi_payment_qr(
                settings=settings,
                invoice_id=inv.id,
                invoice_no=inv.invoice_no,
                amount=due,
            )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return PaymentQROut(**result)


@router.get("/{invoice_id}/payment-qr/{razorpay_qr_id}/status")
def check_razorpay_qr_payment(
    invoice_id: int,
    razorpay_qr_id: str,
    db: Session = Depends(get_db),
) -> dict:
    """Poll Razorpay Dynamic QR and automatically mark the invoice paid when payment arrives."""
    inv = _load_invoice(db, invoice_id)
    settings = get_or_create_settings(db)

    try:
        poll = poll_razorpay_qr_status(settings, razorpay_qr_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    auto_logged = False
    if poll["paid"]:
        already_logged = any(p.razorpay_qr_id == razorpay_qr_id for p in inv.payments)
        if not already_logged and inv.doc_type == "tax_invoice":
            inv.payments.append(
                InvoicePayment(
                    amount=poll["amount_received"],
                    payment_method="UPI",
                    reference_no=razorpay_qr_id,
                    razorpay_qr_id=razorpay_qr_id,
                    notes="Auto-confirmed via Razorpay Dynamic QR",
                )
            )
            _recalculate_payment_status(inv)
            db.commit()
            auto_logged = True

    return {
        **poll,
        "auto_logged": auto_logged,
        "invoice_status": inv.status,
        "balance_due": inv.balance_due,
    }


# --- Multi-Format Output (Color & B/W A4 PDF, 80mm Thermal, Word) & Customer Delivery ---


@router.get("/{invoice_id}/pdf")
def download_invoice_a4_pdf(
    invoice_id: int,
    color_mode: str | None = Query(default=None, pattern="^(color|bw)$"),
    db: Session = Depends(get_db),
) -> Response:
    inv = _load_invoice(db, invoice_id)
    settings = get_or_create_settings(db)
    mode = color_mode or inv.color_mode or "color"
    pdf_bytes = generate_invoice_pdf(inv, settings, color_mode=mode)
    suffix = "_BW" if mode == "bw" else ""
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{inv.invoice_no}{suffix}.pdf"'},
    )


@router.get("/{invoice_id}/thermal.pdf")
def download_invoice_thermal_pdf(invoice_id: int, db: Session = Depends(get_db)) -> Response:
    inv = _load_invoice(db, invoice_id)
    settings = get_or_create_settings(db)
    pdf_bytes = generate_thermal_receipt_pdf(inv, settings)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{inv.invoice_no}_80mm.pdf"'},
    )


@router.get("/{invoice_id}/docx")
def download_invoice_word(invoice_id: int, db: Session = Depends(get_db)) -> Response:
    inv = _load_invoice(db, invoice_id)
    settings = get_or_create_settings(db)
    docx_bytes = generate_invoice_docx(inv, settings)
    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{inv.invoice_no}.docx"'},
    )


@router.post("/{invoice_id}/email")
def email_invoice_pdf(
    invoice_id: int,
    payload: EmailInvoiceIn,
    db: Session = Depends(get_db),
) -> dict:
    inv = _load_invoice(db, invoice_id)
    settings = get_or_create_settings(db)
    mode = payload.color_mode or inv.color_mode or "color"
    pdf_bytes = generate_invoice_pdf(inv, settings, color_mode=mode)
    try:
        return send_invoice_email(
            settings=settings,
            recipient_email=payload.recipient_email,
            invoice_no=inv.invoice_no,
            pdf_bytes=pdf_bytes,
            subject=payload.subject,
            message=payload.message,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gmail SMTP delivery failed: {exc}",
        ) from exc


@router.get("/{invoice_id}/whatsapp-link")
def get_whatsapp_share_link(invoice_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    """Generate a pre-filled WhatsApp message link for sharing invoice totals with the customer."""
    inv = _load_invoice(db, invoice_id)
    settings = get_or_create_settings(db)
    shop = settings.shop_name or "Workshop"
    phone_digits = "".join(ch for ch in (inv.customer_phone or "") if ch.isdigit())
    if len(phone_digits) == 10:
        phone_digits = f"91{phone_digits}"

    doc_label = "Quotation" if inv.doc_type == "quotation" else "Tax Invoice"
    veh_line = f"\nVehicle: {inv.vehicle_reg_no} ({inv.vehicle_make_model})" if inv.vehicle_reg_no else ""
    text = (
        f"Hello {inv.customer_name},\n"
        f"Your {doc_label} *{inv.invoice_no}* from *{shop}* is ready.{veh_line}\n"
        f"Total Amount: Rs. {inv.grand_total:,.2f}\n"
        f"Balance Due: Rs. {inv.balance_due:,.2f}\n"
        f"Thank you for visiting us!"
    )
    base_url = f"https://wa.me/{phone_digits}" if phone_digits else "https://wa.me/"
    return {"url": f"{base_url}?text={quote(text)}", "message": text}