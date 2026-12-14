"""Endpoints: supplier purchase bills (ITC) and daily workshop operating expenses."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from backend.core.database import get_db
from backend.models.purchase import Expense, Purchase
from backend.routers.settings import get_or_create_settings
from backend.schemas.purchase import (
    ExpenseCreate,
    ExpenseOut,
    ExpenseUpdate,
    PurchaseCreate,
    PurchaseOut,
    PurchaseUpdate,
)
from backend.services.gst_calculator import calculate_tax_split, detect_inter_state, round2

router = APIRouter(tags=["Purchases & Expenses"])


# --- Supplier Purchases (ITC) ---


@router.get("/purchases", response_model=list[PurchaseOut])
def list_purchases(
    date_from: date | None = None,
    date_to: date | None = None,
    q: str = Query(default=""),
    db: Session = Depends(get_db),
) -> list[PurchaseOut]:
    stmt = select(Purchase).order_by(Purchase.bill_date.desc(), Purchase.id.desc())
    if date_from:
        stmt = stmt.where(Purchase.bill_date >= date_from)
    if date_to:
        stmt = stmt.where(Purchase.bill_date <= date_to)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Purchase.supplier_name.ilike(like),
                Purchase.supplier_gstin.ilike(like),
                Purchase.bill_no.ilike(like),
            )
        )
    rows = db.execute(stmt).scalars().all()
    return [PurchaseOut.model_validate(r) for r in rows]


@router.post("/purchases", response_model=PurchaseOut, status_code=status.HTTP_201_CREATED)
def create_purchase(payload: PurchaseCreate, db: Session = Depends(get_db)) -> PurchaseOut:
    settings = get_or_create_settings(db)
    auto_inter, derived_state = detect_inter_state(
        business_gstin=settings.gstin,
        business_state_code=settings.state_code,
        customer_gstin=payload.supplier_gstin,
        customer_state_code=payload.supplier_state_code,
    )
    is_inter = payload.is_inter_state if payload.is_inter_state is not None else auto_inter

    cgst = round2(payload.cgst_amount)
    sgst = round2(payload.sgst_amount)
    igst = round2(payload.igst_amount)

    if payload.gst_rate is not None and cgst == 0 and sgst == 0 and igst == 0:
        split = calculate_tax_split(
            taxable_amount=payload.taxable_amount,
            gst_rate=payload.gst_rate,
            is_inter_state=is_inter,
        )
        cgst = split["cgst_amount"]
        sgst = split["sgst_amount"]
        igst = split["igst_amount"]

    total = round2(payload.taxable_amount + cgst + sgst + igst)

    purchase = Purchase(
        supplier_name=payload.supplier_name.strip(),
        supplier_gstin=payload.supplier_gstin,
        supplier_phone=payload.supplier_phone.strip(),
        supplier_state_code=payload.supplier_state_code or derived_state,
        bill_no=payload.bill_no.strip(),
        bill_date=payload.bill_date,
        is_inter_state=is_inter,
        taxable_amount=round2(payload.taxable_amount),
        cgst_amount=cgst,
        sgst_amount=sgst,
        igst_amount=igst,
        total_amount=total,
        itc_eligible=payload.itc_eligible,
        reconciled_gstr2b=payload.reconciled_gstr2b,
        payment_status=payload.payment_status,
        notes=payload.notes.strip(),
    )
    db.add(purchase)
    db.commit()
    db.refresh(purchase)
    return PurchaseOut.model_validate(purchase)


@router.put("/purchases/{purchase_id}", response_model=PurchaseOut)
def update_purchase(
    purchase_id: int,
    payload: PurchaseUpdate,
    db: Session = Depends(get_db),
) -> PurchaseOut:
    purchase = db.get(Purchase, purchase_id)
    if not purchase:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase bill not found.")

    updates = payload.model_dump(exclude_unset=True)
    for field, val in updates.items():
        if val is not None:
            setattr(purchase, field, val)

    purchase.total_amount = round2(
        purchase.taxable_amount + purchase.cgst_amount + purchase.sgst_amount + purchase.igst_amount
    )
    db.commit()
    db.refresh(purchase)
    return PurchaseOut.model_validate(purchase)


@router.patch("/purchases/{purchase_id}/reconcile", response_model=PurchaseOut)
def toggle_gstr2b_reconciled(purchase_id: int, db: Session = Depends(get_db)) -> PurchaseOut:
    """Toggle GSTR-2B reconciliation status for a supplier bill."""
    purchase = db.get(Purchase, purchase_id)
    if not purchase:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase bill not found.")
    purchase.reconciled_gstr2b = not purchase.reconciled_gstr2b
    db.commit()
    db.refresh(purchase)
    return PurchaseOut.model_validate(purchase)


@router.delete("/purchases/{purchase_id}")
def delete_purchase(purchase_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    purchase = db.get(Purchase, purchase_id)
    if not purchase:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase bill not found.")
    db.delete(purchase)
    db.commit()
    return {"status": "deleted"}


# --- Operating Expenses ---


@router.get("/expenses", response_model=list[ExpenseOut])
def list_expenses(
    date_from: date | None = None,
    date_to: date | None = None,
    category: str | None = None,
    q: str = Query(default=""),
    db: Session = Depends(get_db),
) -> list[ExpenseOut]:
    stmt = select(Expense).order_by(Expense.expense_date.desc(), Expense.id.desc())
    if date_from:
        stmt = stmt.where(Expense.expense_date >= date_from)
    if date_to:
        stmt = stmt.where(Expense.expense_date <= date_to)
    if category:
        stmt = stmt.where(Expense.category == category)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Expense.title.ilike(like),
                Expense.category.ilike(like),
                Expense.notes.ilike(like),
            )
        )
    rows = db.execute(stmt).scalars().all()
    return [ExpenseOut.model_validate(r) for r in rows]


@router.post("/expenses", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(payload: ExpenseCreate, db: Session = Depends(get_db)) -> ExpenseOut:
    expense = Expense(**payload.model_dump())
    db.add(expense)
    db.commit()
    db.refresh(expense)
    return ExpenseOut.model_validate(expense)


@router.put("/expenses/{expense_id}", response_model=ExpenseOut)
def update_expense(
    expense_id: int,
    payload: ExpenseUpdate,
    db: Session = Depends(get_db),
) -> ExpenseOut:
    expense = db.get(Expense, expense_id)
    if not expense:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found.")

    for field, val in payload.model_dump(exclude_unset=True).items():
        if val is not None:
            setattr(expense, field, val)

    db.commit()
    db.refresh(expense)
    return ExpenseOut.model_validate(expense)


@router.delete("/expenses/{expense_id}")
def delete_expense(expense_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    expense = db.get(Expense, expense_id)
    if not expense:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found.")
    db.delete(expense)
    db.commit()
    return {"status": "deleted"}