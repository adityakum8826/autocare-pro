"""python-docx editable Word (.docx) Tax Invoice / Quotation export."""

from __future__ import annotations

from io import BytesIO
from typing import Any

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor


def _inr(amount: float) -> str:
    return f"Rs. {float(amount):,.2f}"


def generate_invoice_docx(invoice: Any, settings: Any) -> bytes:
    """Generate a clean, editable Word (.docx) document for a Tax Invoice or Quotation."""
    doc = Document()
    for section in doc.sections:
        section.top_margin = Inches(0.55)
        section.bottom_margin = Inches(0.55)
        section.left_margin = Inches(0.55)
        section.right_margin = Inches(0.55)

    shop_name = getattr(settings, "shop_name", "") or "Workshop"
    doc_title = "QUOTATION / ESTIMATE" if invoice.doc_type == "quotation" else "TAX INVOICE"

    # Header
    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run_shop = title_p.add_run(f"{shop_name}\n")
    run_shop.bold = True
    run_shop.font.size = Pt(16)
    run_shop.font.color.rgb = RGBColor(15, 76, 129)

    sub_parts = []
    if getattr(settings, "address", ""):
        sub_parts.append(settings.address.replace("\n", ", "))
    if getattr(settings, "phone", ""):
        sub_parts.append(f"Phone: {settings.phone}")
    if getattr(settings, "gstin", ""):
        sub_parts.append(f"GSTIN: {settings.gstin}")
    if sub_parts:
        run_sub = title_p.add_run(" | ".join(sub_parts) + "\n")
        run_sub.font.size = Pt(9)

    run_type = title_p.add_run(doc_title)
    run_type.bold = True
    run_type.font.size = Pt(12)

    # Metadata & Party Table
    meta_table = doc.add_table(rows=1, cols=2)
    meta_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    meta_table.style = "Table Grid"
    left_cell, right_cell = meta_table.rows[0].cells

    left_lines = [
        f"Bill To: {invoice.customer_name}",
        f"Phone: {invoice.customer_phone or '-'}",
        f"Address: {invoice.customer_address or '-'}",
        f"GSTIN: {invoice.customer_gstin or '-'}",
    ]
    if invoice.vehicle_reg_no:
        left_lines.append(
            f"Vehicle: {invoice.vehicle_reg_no} ({invoice.vehicle_make_model or '-'})"
            + (f" | Odo: {invoice.odometer_km:,} km" if invoice.odometer_km is not None else "")
        )
    left_cell.text = "\n".join(left_lines)

    right_lines = [
        f"Document No: {invoice.invoice_no}",
        f"Date: {invoice.issue_date.strftime('%d-%b-%Y')}",
        f"Due Date: {invoice.due_date.strftime('%d-%b-%Y') if invoice.due_date else '-'}",
        f"Status: {invoice.status.upper()}",
        f"Supply: {'Inter-State (IGST)' if invoice.is_inter_state else 'Intra-State (CGST+SGST)'}",
    ]
    if invoice.source_job_card_no:
        right_lines.append(f"Job Card: {invoice.source_job_card_no}")
    right_cell.text = "\n".join(right_lines)

    doc.add_paragraph()

    # Items Table
    headers = ["#", "Part / Service Description", "HSN/SAC", "Qty", "Rate", "Taxable", "GST %", "Total"]
    items_table = doc.add_table(rows=1, cols=len(headers))
    items_table.style = "Table Grid"
    for idx, heading in enumerate(headers):
        cell = items_table.rows[0].cells[idx]
        p = cell.paragraphs[0]
        r = p.add_run(heading)
        r.bold = True
        r.font.size = Pt(8.5)

    for idx, line in enumerate(invoice.items, start=1):
        row_cells = items_table.add_row().cells
        desc = line.item_name
        extras = []
        if line.serial_no:
            extras.append(f"S/N: {line.serial_no}")
        if line.warranty_months:
            extras.append(f"Warranty: {line.warranty_months} mo")
        if extras:
            desc += f" ({', '.join(extras)})"

        values = [
            str(idx),
            desc,
            line.hsn_sac or "-",
            f"{line.quantity:g} {line.unit}",
            f"{line.unit_price:,.2f}",
            f"{line.taxable_value:,.2f}",
            f"{line.gst_rate:g}%",
            f"{line.line_total:,.2f}",
        ]
        for col_idx, val in enumerate(values):
            p = row_cells[col_idx].paragraphs[0]
            r = p.add_run(val)
            r.font.size = Pt(8.5)
            if col_idx >= 3:
                p.alignment = WD_ALIGN_PARAGRAPH.RIGHT

    doc.add_paragraph()

    # Totals Table
    totals_rows = [("Subtotal", _inr(invoice.subtotal))]
    if invoice.discount_amount > 0:
        totals_rows.append(("Discount", f"- {_inr(invoice.discount_amount)}"))
    totals_rows.append(("Taxable Value", _inr(invoice.taxable_amount)))
    if invoice.is_inter_state:
        totals_rows.append(("IGST", _inr(invoice.igst_amount)))
    else:
        totals_rows.append(("CGST", _inr(invoice.cgst_amount)))
        totals_rows.append(("SGST", _inr(invoice.sgst_amount)))
    if abs(invoice.round_off) >= 0.005:
        totals_rows.append(("Round Off", _inr(invoice.round_off)))
    totals_rows.append(("GRAND TOTAL", _inr(invoice.grand_total)))
    if invoice.doc_type == "tax_invoice":
        totals_rows.append(("Amount Paid", _inr(invoice.amount_paid)))
        totals_rows.append(("Balance Due", _inr(invoice.balance_due)))

    totals_table = doc.add_table(rows=len(totals_rows), cols=2)
    totals_table.style = "Table Grid"
    for row_idx, (label, val) in enumerate(totals_rows):
        c0, c1 = totals_table.rows[row_idx].cells
        r0 = c0.paragraphs[0].add_run(label)
        r1 = c1.paragraphs[0].add_run(val)
        c1.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
        if label == "GRAND TOTAL":
            r0.bold = True
            r1.bold = True

    if invoice.notes:
        doc.add_paragraph(f"Notes: {invoice.notes}")
    terms_text = invoice.terms or getattr(settings, "invoice_terms", "")
    if terms_text:
        doc.add_paragraph(f"Terms & Conditions:\n{terms_text}")

    sig_p = doc.add_paragraph(f"\nFor {shop_name}\n\nAuthorized Signatory")
    sig_p.alignment = WD_ALIGN_PARAGRAPH.RIGHT

    buf = BytesIO()
    doc.save(buf)
    return buf.getvalue()