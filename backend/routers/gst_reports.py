"""Endpoints: GSTR-1 JSON, GSTR-3B Rule 88A set-off, GSTR-2B reconciliation, CA ZIP, and Sales Reports."""

from __future__ import annotations

import calendar
import json
import zipfile
from datetime import date
from io import BytesIO

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from backend.core.database import get_db
from backend.models.invoice import CreditDebitNote, Invoice
from backend.models.purchase import Expense, Purchase
from backend.routers.settings import get_or_create_settings
from backend.schemas.report import Gstr2bReconcileItem, Gstr2bReportOut, Gstr3bSummaryOut
from backend.services.excel_service import export_sales_report_excel
from backend.services.gst_calculator import build_gstr1_json, calculate_rule_88a_setoff, round2
from backend.services.pdf_generator import generate_sales_report_pdf

router = APIRouter(prefix="/gst", tags=["GST Compliance & CA Reports"])


def _resolve_period_bounds(month: int | None, year: int | None) -> tuple[date, date, str, str]:
    today = date.today()
    y = year or today.year
    m = month or today.month
    if not (1 <= m <= 12):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Month must be between 1 and 12.")
    last_day = calendar.monthrange(y, m)[1]
    start = date(y, m, 1)
    end = date(y, m, last_day)
    label = start.strftime("%b-%Y")
    fp_mmyyyy = f"{m:02d}{y}"
    return start, end, label, fp_mmyyyy


def _query_period_records(db: Session, start: date, end: date):
    invoices = (
        db.execute(
            select(Invoice)
            .options(selectinload(Invoice.items))
            .where(
                Invoice.doc_type == "tax_invoice",
                Invoice.status != "cancelled",
                Invoice.issue_date >= start,
                Invoice.issue_date <= end,
            )
            .order_by(Invoice.issue_date.asc(), Invoice.id.asc())
        )
        .scalars()
        .all()
    )
    notes = (
        db.execute(
            select(CreditDebitNote)
            .options(selectinload(CreditDebitNote.original_invoice))
            .where(
                CreditDebitNote.issue_date >= start,
                CreditDebitNote.issue_date <= end,
            )
            .order_by(CreditDebitNote.issue_date.asc())
        )
        .scalars()
        .all()
    )
    purchases = (
        db.execute(
            select(Purchase)
            .where(Purchase.bill_date >= start, Purchase.bill_date <= end)
            .order_by(Purchase.bill_date.asc())
        )
        .scalars()
        .all()
    )
    expenses = (
        db.execute(
            select(Expense)
            .where(Expense.expense_date >= start, Expense.expense_date <= end)
            .order_by(Expense.expense_date.asc())
        )
        .scalars()
        .all()
    )
    return invoices, notes, purchases, expenses


def _compute_gstr3b(period_label: str, invoices, notes, purchases) -> Gstr3bSummaryOut:
    taxable_out = sum(i.taxable_amount for i in invoices)
    out_igst = sum(i.igst_amount for i in invoices)
    out_cgst = sum(i.cgst_amount for i in invoices)
    out_sgst = sum(i.sgst_amount for i in invoices)

    for n in notes:
        sign = -1.0 if n.note_type == "credit_note" else 1.0
        taxable_out += sign * n.taxable_amount
        out_igst += sign * n.igst_amount
        out_cgst += sign * n.cgst_amount
        out_sgst += sign * n.sgst_amount

    eligible_purchases = [p for p in purchases if p.itc_eligible]
    itc_igst = round2(sum(p.igst_amount for p in eligible_purchases))
    itc_cgst = round2(sum(p.cgst_amount for p in eligible_purchases))
    itc_sgst = round2(sum(p.sgst_amount for p in eligible_purchases))

    setoff = calculate_rule_88a_setoff(
        output_igst=max(round2(out_igst), 0.0),
        output_cgst=max(round2(out_cgst), 0.0),
        output_sgst=max(round2(out_sgst), 0.0),
        itc_igst=itc_igst,
        itc_cgst=itc_cgst,
        itc_sgst=itc_sgst,
    )

    return Gstr3bSummaryOut(
        period=period_label,
        taxable_outward_supplies=round2(max(taxable_out, 0.0)),
        output_igst=round2(max(out_igst, 0.0)),
        output_cgst=round2(max(out_cgst, 0.0)),
        output_sgst=round2(max(out_sgst, 0.0)),
        itc_igst=itc_igst,
        itc_cgst=itc_cgst,
        itc_sgst=itc_sgst,
        setoff_breakdown=setoff["setoff_breakdown"],
        net_cash_igst=setoff["net_cash_igst"],
        net_cash_cgst=setoff["net_cash_cgst"],
        net_cash_sgst=setoff["net_cash_sgst"],
        total_net_cash_payable=setoff["total_net_cash_payable"],
        closing_itc_igst=setoff["closing_itc_igst"],
        closing_itc_cgst=setoff["closing_itc_cgst"],
        closing_itc_sgst=setoff["closing_itc_sgst"],
    )


@router.get("/gstr1")
def get_gstr1_json(
    month: int | None = Query(default=None, ge=1, le=12),
    year: int | None = Query(default=None, ge=2020, le=2100),
    download: bool = False,
    db: Session = Depends(get_db),
):
    """Return portal-ready GSTR-1 JSON (B2B, B2CL, B2CS, CDNR, HSN summary)."""
    start, end, label, fp = _resolve_period_bounds(month, year)
    settings = get_or_create_settings(db)
    invoices, notes, _, _ = _query_period_records(db, start, end)
    payload = build_gstr1_json(
        gstin=settings.gstin,
        filing_period_mmyyyy=fp,
        invoices=invoices,
        credit_debit_notes=notes,
    )
    if download:
        return Response(
            content=json.dumps(payload, indent=2).encode("utf-8"),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="GSTR1_{label}.json"'},
        )
    return payload


@router.get("/gstr3b", response_model=Gstr3bSummaryOut)
def get_gstr3b_summary(
    month: int | None = Query(default=None, ge=1, le=12),
    year: int | None = Query(default=None, ge=2020, le=2100),
    db: Session = Depends(get_db),
) -> Gstr3bSummaryOut:
    """Compute GSTR-3B output tax liability vs available ITC using Rule 88A set-off logic."""
    start, end, label, _ = _resolve_period_bounds(month, year)
    invoices, notes, purchases, _ = _query_period_records(db, start, end)
    return _compute_gstr3b(label, invoices, notes, purchases)


@router.get("/gstr2b", response_model=Gstr2bReportOut)
def get_gstr2b_reconciliation(
    month: int | None = Query(default=None, ge=1, le=12),
    year: int | None = Query(default=None, ge=2020, le=2100),
    db: Session = Depends(get_db),
) -> Gstr2bReportOut:
    """List supplier bills for GSTR-2B ITC reconciliation."""
    start, end, label, _ = _resolve_period_bounds(month, year)
    _, _, purchases, _ = _query_period_records(db, start, end)

    items: list[Gstr2bReconcileItem] = []
    reconciled_count = 0
    eligible_itc = 0.0
    reconciled_itc = 0.0

    for p in purchases:
        total_tax = round2(p.cgst_amount + p.sgst_amount + p.igst_amount)
        if p.reconciled_gstr2b:
            reconciled_count += 1
        if p.itc_eligible:
            eligible_itc = round2(eligible_itc + total_tax)
            if p.reconciled_gstr2b:
                reconciled_itc = round2(reconciled_itc + total_tax)

        items.append(
            Gstr2bReconcileItem(
                purchase_id=p.id,
                supplier_name=p.supplier_name,
                supplier_gstin=p.supplier_gstin,
                bill_no=p.bill_no,
                bill_date=p.bill_date.isoformat(),
                taxable_amount=p.taxable_amount,
                total_tax=total_tax,
                itc_eligible=p.itc_eligible,
                reconciled_gstr2b=p.reconciled_gstr2b,
            )
        )

    return Gstr2bReportOut(
        period=label,
        total_bills=len(purchases),
        reconciled_count=reconciled_count,
        unreconciled_count=len(purchases) - reconciled_count,
        eligible_itc_total=eligible_itc,
        reconciled_itc_total=reconciled_itc,
        pending_itc_total=round2(max(eligible_itc - reconciled_itc, 0.0)),
        items=items,
    )


@router.get("/sales-report.pdf")
def download_sales_report_pdf(
    month: int | None = Query(default=None, ge=1, le=12),
    year: int | None = Query(default=None, ge=2020, le=2100),
    db: Session = Depends(get_db),
) -> Response:
    start, end, label, _ = _resolve_period_bounds(month, year)
    settings = get_or_create_settings(db)
    invoices, _, _, _ = _query_period_records(db, start, end)
    pdf_bytes = generate_sales_report_pdf(label, invoices, settings)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="Sales_Report_{label}.pdf"'},
    )


@router.get("/sales-report.xlsx")
def download_sales_report_excel(
    month: int | None = Query(default=None, ge=1, le=12),
    year: int | None = Query(default=None, ge=2020, le=2100),
    db: Session = Depends(get_db),
) -> Response:
    start, end, label, _ = _resolve_period_bounds(month, year)
    invoices, _, purchases, expenses = _query_period_records(db, start, end)
    xlsx_bytes = export_sales_report_excel(label, invoices, purchases, expenses)
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="GST_Register_{label}.xlsx"'},
    )


@router.get("/ca-bundle.zip")
def download_monthly_ca_bundle(
    month: int | None = Query(default=None, ge=1, le=12),
    year: int | None = Query(default=None, ge=2020, le=2100),
    db: Session = Depends(get_db),
) -> Response:
    """Export Monthly CA ZIP bundle containing GSTR-1 JSON, GSTR-3B JSON, Sales PDF, and Excel Register."""
    start, end, label, fp = _resolve_period_bounds(month, year)
    settings = get_or_create_settings(db)
    invoices, notes, purchases, expenses = _query_period_records(db, start, end)

    gstr1_data = build_gstr1_json(settings.gstin, fp, invoices, notes)
    gstr3b_data = _compute_gstr3b(label, invoices, notes, purchases).model_dump()
    sales_pdf = generate_sales_report_pdf(label, invoices, settings)
    register_xlsx = export_sales_report_excel(label, invoices, purchases, expenses)

    zip_buf = BytesIO()
    with zipfile.ZipFile(zip_buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"GSTR1_{label}.json", json.dumps(gstr1_data, indent=2))
        zf.writestr(f"GSTR3B_Summary_{label}.json", json.dumps(gstr3b_data, indent=2))
        zf.writestr(f"Sales_Report_{label}.pdf", sales_pdf)
        zf.writestr(f"GST_Sales_Purchase_Expenses_{label}.xlsx", register_xlsx)

    return Response(
        content=zip_buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="CA_GST_Bundle_{label}.zip"'},
    )