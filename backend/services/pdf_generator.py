"""ReportLab A4 invoices (Color & Black/White), 80mm thermal receipts, job-card claim slips, statements, and reports.

SRS FR-02 Compliance: Payment QR is strictly NEVER printed inside any invoice PDF.
"""

from __future__ import annotations

from io import BytesIO
from pathlib import Path
from typing import Any

from PIL import Image as PilImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _safe_hex_color(hex_code: str | None, fallback: str = "#0f4c81") -> colors.Color:
    try:
        return colors.HexColor(hex_code or fallback)
    except Exception:
        return colors.HexColor(fallback)


def _inr(amount: float) -> str:
    return f"Rs. {float(amount):,.2f}"


def _build_logo_flowable(
    logo_path: str | None,
    grayscale: bool = False,
    max_w: float = 36 * mm,
    max_h: float = 18 * mm,
) -> Any:
    if not logo_path:
        return ""
    path = Path(logo_path)
    if not path.exists() or not path.is_file():
        return ""
    try:
        if grayscale:
            with PilImage.open(path) as im:
                gray = im.convert("LA") if "A" in im.getbands() else im.convert("L")
                tmp = BytesIO()
                gray.save(tmp, format="PNG")
                tmp.seek(0)
                img = Image(tmp)
                img._restrictSize(max_w, max_h)
                return img
        img = Image(str(path))
        img._restrictSize(max_w, max_h)
        return img
    except Exception:
        return ""


def generate_invoice_pdf(invoice: Any, settings: Any, color_mode: str | None = None) -> bytes:
    """Generate an A4 GST Tax Invoice or Quotation PDF in Full Color or crisp Black & White."""
    buf = BytesIO()
    effective_mode = (color_mode or getattr(invoice, "color_mode", "color") or "color").lower()
    is_bw = effective_mode == "bw"

    accent = colors.HexColor("#111111") if is_bw else _safe_hex_color(getattr(settings, "pdf_accent_color", "#0f4c81"))
    text_dark = colors.black if is_bw else colors.HexColor("#0f172a")
    text_muted_hex = "#333333" if is_bw else "#475569"
    sub_text_color = colors.HexColor("#1f2937") if is_bw else colors.HexColor("#334155")
    box_bg = colors.white if is_bw else colors.HexColor("#f8fafc")
    row_alt_bg = colors.HexColor("#f3f4f6") if is_bw else colors.HexColor("#f8fafc")
    border_col = colors.HexColor("#666666") if is_bw else colors.HexColor("#cbd5e1")
    total_bg = colors.HexColor("#e5e7eb") if is_bw else colors.HexColor("#e2e8f0")

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
        title=f"{invoice.invoice_no}",
    )

    styles = getSampleStyleSheet()
    style_sub = ParagraphStyle("InvSub", parent=styles["Normal"], fontSize=8.5, leading=11, textColor=sub_text_color)
    style_right = ParagraphStyle("InvRight", parent=styles["Normal"], fontSize=8.5, leading=11, alignment=TA_RIGHT, textColor=text_dark)
    style_cell = ParagraphStyle("Cell", parent=styles["Normal"], fontSize=8, leading=10, textColor=text_dark)
    style_cell_right = ParagraphStyle("CellR", parent=styles["Normal"], fontSize=8, leading=10, alignment=TA_RIGHT, textColor=text_dark)
    style_hdr = ParagraphStyle("Hdr", parent=styles["Normal"], fontSize=8, leading=10, textColor=colors.white, fontName="Helvetica-Bold")
    style_hdr_r = ParagraphStyle("HdrR", parent=style_hdr, alignment=TA_RIGHT)

    doc_title = "QUOTATION / ESTIMATE" if invoice.doc_type == "quotation" else "TAX INVOICE"
    shop_name = getattr(settings, "shop_name", "") or "Workshop"
    tagline = getattr(settings, "tagline", "")
    shop_lines = [f"<b>{shop_name}</b>"]
    if tagline:
        shop_lines.append(tagline)
    if getattr(settings, "address", ""):
        shop_lines.append(settings.address.replace("\n", "<br/>"))
    contact_parts = []
    if getattr(settings, "phone", ""):
        contact_parts.append(f"Phone: {settings.phone}")
    if getattr(settings, "email", ""):
        contact_parts.append(f"Email: {settings.email}")
    if contact_parts:
        shop_lines.append(" | ".join(contact_parts))
    if getattr(settings, "gstin", ""):
        state_txt = f" ({settings.state_name} - {settings.state_code})" if getattr(settings, "state_code", "") else ""
        shop_lines.append(f"<b>GSTIN:</b> {settings.gstin}{state_txt}")

    tax_mode_label = "Prices Inclusive of GST" if getattr(invoice, "tax_inclusive", False) else "Prices Exclusive of GST"
    meta_lines = [
        f"<b><font size='12' color='{accent.hexval()}'>{doc_title}</font></b>",
        f"<b>No:</b> {invoice.invoice_no}",
        f"<b>Date:</b> {invoice.issue_date.strftime('%d-%b-%Y')}",
    ]
    if invoice.due_date:
        meta_lines.append(f"<b>Due Date:</b> {invoice.due_date.strftime('%d-%b-%Y')}")
    if invoice.source_job_card_no:
        meta_lines.append(f"<b>Job Card:</b> {invoice.source_job_card_no}")
    meta_lines.append(f"<b>Tax Mode:</b> {tax_mode_label}")
    meta_lines.append(f"<b>Status:</b> {invoice.status.upper()}")

    logo = _build_logo_flowable(getattr(settings, "logo_path", ""), grayscale=is_bw)
    if logo:
        header_tbl = Table(
            [[logo, Paragraph("<br/>".join(shop_lines), style_sub), Paragraph("<br/>".join(meta_lines), style_right)]],
            colWidths=[38 * mm, 92 * mm, 56 * mm],
        )
    else:
        header_tbl = Table(
            [[Paragraph("<br/>".join(shop_lines), style_sub), Paragraph("<br/>".join(meta_lines), style_right)]],
            colWidths=[122 * mm, 64 * mm],
        )
    header_tbl.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LINEBELOW", (0, 0), (-1, 0), 1.2, accent),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
            ]
        )
    )

    elements: list[Any] = [header_tbl, Spacer(1, 5 * mm)]

    # Customer & Vehicle Block
    cust_lines = [f"<b>Bill To:</b> {invoice.customer_name}"]
    if invoice.customer_phone:
        cust_lines.append(f"Phone: {invoice.customer_phone}")
    if invoice.customer_email:
        cust_lines.append(f"Email: {invoice.customer_email}")
    if invoice.customer_address:
        cust_lines.append(invoice.customer_address.replace("\n", "<br/>"))
    if invoice.customer_gstin:
        cust_lines.append(f"<b>Customer GSTIN:</b> {invoice.customer_gstin}")
    if invoice.place_of_supply_code:
        supply_type = "Inter-State (IGST)" if invoice.is_inter_state else "Intra-State (CGST+SGST)"
        cust_lines.append(f"Place of Supply: State {invoice.place_of_supply_code} | {supply_type}")

    veh_lines = ["<b>Vehicle & Service Info</b>"]
    veh_lines.append(f"Reg. No: {invoice.vehicle_reg_no or '-'}")
    veh_lines.append(f"Model: {invoice.vehicle_make_model or '-'}")
    veh_lines.append(f"Odometer: {f'{invoice.odometer_km:,} km' if invoice.odometer_km is not None else '-'}")

    party_tbl = Table(
        [[Paragraph("<br/>".join(cust_lines), style_sub), Paragraph("<br/>".join(veh_lines), style_sub)]],
        colWidths=[116 * mm, 70 * mm],
    )
    party_tbl.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BOX", (0, 0), (-1, -1), 0.5, border_col),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, border_col),
                ("BACKGROUND", (0, 0), (-1, -1), box_bg),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.extend([party_tbl, Spacer(1, 5 * mm)])

    rate_header = "Rate (Incl.)" if getattr(invoice, "tax_inclusive", False) else "Rate"

    # Line Items Table
    item_rows: list[list[Any]] = [
        [
            Paragraph("#", style_hdr),
            Paragraph("Description / Serial & Warranty", style_hdr),
            Paragraph("HSN/SAC", style_hdr),
            Paragraph("Qty", style_hdr_r),
            Paragraph(rate_header, style_hdr_r),
            Paragraph("Taxable", style_hdr_r),
            Paragraph("GST %", style_hdr_r),
            Paragraph("Total", style_hdr_r),
        ]
    ]
    for idx, line in enumerate(invoice.items, start=1):
        desc = f"<b>{line.item_name}</b>"
        extras = []
        if line.sku:
            extras.append(f"SKU: {line.sku}")
        if line.serial_no:
            extras.append(f"S/N: {line.serial_no}")
        if line.warranty_months:
            extras.append(f"Warranty: {line.warranty_months} mo")
        if extras:
            desc += f"<br/><font size='7' color='{text_muted_hex}'>{' | '.join(extras)}</font>"

        qty_str = f"{line.quantity:g} {line.unit}"
        item_rows.append(
            [
                Paragraph(str(idx), style_cell),
                Paragraph(desc, style_cell),
                Paragraph(line.hsn_sac or "-", style_cell),
                Paragraph(qty_str, style_cell_right),
                Paragraph(f"{line.unit_price:,.2f}", style_cell_right),
                Paragraph(f"{line.taxable_value:,.2f}", style_cell_right),
                Paragraph(f"{line.gst_rate:g}%", style_cell_right),
                Paragraph(f"{line.line_total:,.2f}", style_cell_right),
            ]
        )

    items_tbl = Table(
        item_rows,
        colWidths=[8 * mm, 64 * mm, 20 * mm, 18 * mm, 21 * mm, 21 * mm, 12 * mm, 22 * mm],
        repeatRows=1,
    )
    items_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), accent),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, row_alt_bg]),
                ("GRID", (0, 0), (-1, -1), 0.35, border_col),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.extend([items_tbl, Spacer(1, 5 * mm)])

    # Left: Bank Details & Terms (NO Payment QR per FR-02) | Right: Totals Summary
    bank_lines = ["<b>Bank Details</b>"]
    if getattr(settings, "bank_name", ""):
        bank_lines.append(f"Bank: {settings.bank_name}")
    if getattr(settings, "account_holder_name", ""):
        bank_lines.append(f"A/c Name: {settings.account_holder_name}")
    if getattr(settings, "account_number", ""):
        bank_lines.append(f"A/c No: {settings.account_number}")
    if getattr(settings, "ifsc_code", ""):
        bank_lines.append(f"IFSC: {settings.ifsc_code}")
    if getattr(settings, "branch_name", ""):
        bank_lines.append(f"Branch: {settings.branch_name}")
    if len(bank_lines) == 1:
        bank_lines.append("Configured in Business Settings.")

    if invoice.notes:
        bank_lines.append(f"<br/><b>Notes:</b> {invoice.notes}")
    terms_text = invoice.terms or getattr(settings, "invoice_terms", "")
    if terms_text:
        bank_lines.append(f"<br/><b>Terms:</b> {terms_text.replace(chr(10), '<br/>')}")

    subtotal_label = "Subtotal (Incl. GST)" if getattr(invoice, "tax_inclusive", False) else "Subtotal"
    totals_rows = [
        [subtotal_label, _inr(invoice.subtotal)],
    ]
    if invoice.discount_amount > 0:
        totals_rows.append(["Discount", f"- {_inr(invoice.discount_amount)}"])
    totals_rows.append(["Taxable Value", _inr(invoice.taxable_amount)])
    if invoice.is_inter_state:
        totals_rows.append(["IGST", _inr(invoice.igst_amount)])
    else:
        totals_rows.append(["CGST", _inr(invoice.cgst_amount)])
        totals_rows.append(["SGST", _inr(invoice.sgst_amount)])
    if abs(invoice.round_off) >= 0.005:
        totals_rows.append(["Round Off", _inr(invoice.round_off)])
    totals_rows.append(["GRAND TOTAL", _inr(invoice.grand_total)])
    if invoice.doc_type == "tax_invoice":
        totals_rows.append(["Amount Paid", _inr(invoice.amount_paid)])
        totals_rows.append(["Balance Due", _inr(invoice.balance_due)])

    totals_tbl = Table(totals_rows, colWidths=[38 * mm, 34 * mm])
    totals_tbl.setStyle(
        TableStyle(
            [
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("TEXTCOLOR", (0, 0), (-1, -1), text_dark),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.35, border_col),
                ("PADDING", (0, 0), (-1, -1), 4),
                ("FONTNAME", (0, -3 if invoice.doc_type == "tax_invoice" else -1), (-1, -3 if invoice.doc_type == "tax_invoice" else -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, -3 if invoice.doc_type == "tax_invoice" else -1), (-1, -3 if invoice.doc_type == "tax_invoice" else -1), total_bg),
            ]
        )
    )

    footer_tbl = Table(
        [[Paragraph("<br/>".join(bank_lines), style_sub), totals_tbl]],
        colWidths=[112 * mm, 74 * mm],
    )
    footer_tbl.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    elements.extend([footer_tbl, Spacer(1, 8 * mm)])

    sig_style = ParagraphStyle("Sig", parent=styles["Normal"], fontSize=8.5, alignment=TA_RIGHT, textColor=text_dark)
    elements.append(Paragraph(f"For <b>{shop_name}</b><br/><br/><br/>Authorized Signatory", sig_style))

    doc.build(elements)
    return buf.getvalue()


def generate_thermal_receipt_pdf(invoice: Any, settings: Any) -> bytes:
    """Generate an 80mm thermal POS receipt PDF (inherently monochrome B&W)."""
    buf = BytesIO()
    width = 80 * mm
    estimated_height = (128 + max(len(invoice.items), 1) * 11) * mm
    doc = SimpleDocTemplate(
        buf,
        pagesize=(width, estimated_height),
        leftMargin=4 * mm,
        rightMargin=4 * mm,
        topMargin=5 * mm,
        bottomMargin=5 * mm,
    )

    styles = getSampleStyleSheet()
    center = ParagraphStyle("TC", parent=styles["Normal"], fontSize=8, leading=10, alignment=TA_CENTER)
    left = ParagraphStyle("TL", parent=styles["Normal"], fontSize=7.5, leading=9.5, alignment=TA_LEFT)
    right = ParagraphStyle("TR", parent=styles["Normal"], fontSize=7.5, leading=9.5, alignment=TA_RIGHT)

    shop_name = getattr(settings, "shop_name", "") or "Workshop"
    doc_label = "ESTIMATE SLIP" if invoice.doc_type == "quotation" else "TAX INVOICE RECEIPT"

    elements: list[Any] = [
        Paragraph(f"<b>{shop_name}</b>", ParagraphStyle("TH", parent=center, fontSize=10)),
    ]
    if getattr(settings, "address", ""):
        elements.append(Paragraph(settings.address.replace("\n", ", "), center))
    if getattr(settings, "phone", ""):
        elements.append(Paragraph(f"Ph: {settings.phone}", center))
    if getattr(settings, "gstin", ""):
        elements.append(Paragraph(f"GSTIN: {settings.gstin}", center))

    elements.append(Spacer(1, 2 * mm))
    elements.append(Paragraph(f"<b>--- {doc_label} ---</b>", center))
    if getattr(invoice, "tax_inclusive", False):
        elements.append(Paragraph("(Rates Inclusive of GST)", center))
    elements.append(Spacer(1, 2 * mm))

    info = [
        f"No: <b>{invoice.invoice_no}</b> | Date: {invoice.issue_date.strftime('%d/%m/%y')}",
        f"Customer: {invoice.customer_name}",
    ]
    if invoice.vehicle_reg_no:
        info.append(f"Vehicle: {invoice.vehicle_reg_no} ({invoice.vehicle_make_model or '-'})")
    elements.append(Paragraph("<br/>".join(info), left))
    elements.append(Spacer(1, 2 * mm))

    rows = [[Paragraph("<b>Item</b>", left), Paragraph("<b>Qty</b>", right), Paragraph("<b>Amt</b>", right)]]
    for line in invoice.items:
        rows.append(
            [
                Paragraph(f"{line.item_name}<br/><font size='6'>GST {line.gst_rate:g}%</font>", left),
                Paragraph(f"{line.quantity:g}", right),
                Paragraph(f"{line.line_total:,.2f}", right),
            ]
        )

    tbl = Table(rows, colWidths=[42 * mm, 11 * mm, 19 * mm])
    tbl.setStyle(
        TableStyle(
            [
                ("LINEABOVE", (0, 0), (-1, 0), 0.6, colors.black),
                ("LINEBELOW", (0, 0), (-1, 0), 0.6, colors.black),
                ("LINEBELOW", (0, -1), (-1, -1), 0.6, colors.black),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )
    elements.append(tbl)
    elements.append(Spacer(1, 2 * mm))

    summary_rows = [["Taxable:", f"{invoice.taxable_amount:,.2f}"]]
    if invoice.is_inter_state:
        summary_rows.append(["IGST:", f"{invoice.igst_amount:,.2f}"])
    else:
        summary_rows.append(["CGST:", f"{invoice.cgst_amount:,.2f}"])
        summary_rows.append(["SGST:", f"{invoice.sgst_amount:,.2f}"])
    summary_rows.append(["TOTAL:", _inr(invoice.grand_total)])
    if invoice.doc_type == "tax_invoice":
        summary_rows.append(["Paid:", _inr(invoice.amount_paid)])
        summary_rows.append(["Balance:", _inr(invoice.balance_due)])

    s_tbl = Table(summary_rows, colWidths=[38 * mm, 34 * mm])
    s_tbl.setStyle(
        TableStyle(
            [
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("FONTNAME", (0, -3 if invoice.doc_type == "tax_invoice" else -1), (-1, -3 if invoice.doc_type == "tax_invoice" else -1), "Helvetica-Bold"),
                ("TOPPADDING", (0, 0), (-1, -1), 1.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
            ]
        )
    )
    elements.append(s_tbl)
    elements.append(Spacer(1, 4 * mm))
    elements.append(Paragraph("Thank you! Drive / Ride Safe.", center))

    doc.build(elements)
    return buf.getvalue()


def generate_job_card_slip_pdf(job_card: Any, settings: Any, thermal: bool = False) -> bytes:
    """Generate an 80mm or A4 Workshop Drop-Off Claim Slip for a Job Card."""
    buf = BytesIO()
    accent = _safe_hex_color(getattr(settings, "pdf_accent_color", "#0f4c81"))
    shop_name = getattr(settings, "shop_name", "") or "Workshop"

    if thermal:
        page_size = (80 * mm, 165 * mm)
        margins = 4 * mm
        col_w = [26 * mm, 46 * mm]
        font_sz = 7.5
    else:
        page_size = A4
        margins = 14 * mm
        col_w = [52 * mm, 130 * mm]
        font_sz = 9.5

    doc = SimpleDocTemplate(
        buf,
        pagesize=page_size,
        leftMargin=margins,
        rightMargin=margins,
        topMargin=margins,
        bottomMargin=margins,
    )
    styles = getSampleStyleSheet()
    hdr_style = ParagraphStyle("JCH", parent=styles["Heading2"], fontSize=11 if thermal else 15, alignment=TA_CENTER, textColor=accent)
    sub_style = ParagraphStyle("JCS", parent=styles["Normal"], fontSize=font_sz, leading=font_sz + 3, alignment=TA_CENTER)
    cell_style = ParagraphStyle("JCC", parent=styles["Normal"], fontSize=font_sz, leading=font_sz + 2.5)

    elements: list[Any] = [
        Paragraph(f"<b>{shop_name}</b>", hdr_style),
        Paragraph("VEHICLE DROP-OFF CLAIM SLIP / JOB CARD", sub_style),
        Spacer(1, 3 * mm),
    ]

    cust_name = job_card.customer.name if job_card.customer else "-"
    cust_phone = job_card.customer.phone if job_card.customer else "-"
    veh_reg = job_card.vehicle.registration_no if job_card.vehicle else "-"
    veh_model = job_card.vehicle.make_model if job_card.vehicle else "-"
    veh_type = job_card.vehicle.vehicle_type if job_card.vehicle else "-"

    rows = [
        ["Job Card No", Paragraph(f"<b>{job_card.job_card_no}</b>", cell_style)],
        ["Date & Time", job_card.created_at.strftime("%d-%b-%Y %I:%M %p")],
        ["Status", job_card.status],
        ["Customer", f"{cust_name} ({cust_phone})"],
        ["Vehicle", f"{veh_reg} — {veh_type} {veh_model}".strip()],
        ["Odometer / Fuel", f"{job_card.odometer_in:,} km | Fuel: {job_card.fuel_level}"],
        ["Mechanic", job_card.mechanic_assigned or "Unassigned"],
        ["Complaints", Paragraph((job_card.reported_complaints or "-").replace("\n", "<br/>"), cell_style)],
        ["Accessories", Paragraph((job_card.accessories_received or "None").replace("\n", "<br/>"), cell_style)],
        ["Estimated Cost", _inr(job_card.estimated_cost)],
        ["Advance Paid", _inr(job_card.advance_paid)],
    ]

    tbl = Table(rows, colWidths=col_w)
    tbl.setStyle(
        TableStyle(
            [
                ("FONTSIZE", (0, 0), (-1, -1), font_sz),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f8fafc")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(tbl)
    elements.append(Spacer(1, 6 * mm))
    elements.append(Paragraph("Please present this slip at the time of vehicle delivery.", sub_style))
    if not thermal:
        elements.append(Spacer(1, 12 * mm))
        sig_tbl = Table(
            [["Customer Signature", "Workshop Advisor Signature"]],
            colWidths=[91 * mm, 91 * mm],
        )
        sig_tbl.setStyle(
            TableStyle(
                [
                    ("LINEABOVE", (0, 0), (0, 0), 0.5, colors.black),
                    ("LINEABOVE", (1, 0), (1, 0), 0.5, colors.black),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elements.append(sig_tbl)

    doc.build(elements)
    return buf.getvalue()


def generate_customer_statement_pdf(
    customer: Any,
    entries: list[dict[str, Any]],
    total_billed: float,
    total_paid: float,
    pending_balance: float,
    settings: Any,
) -> bytes:
    """Generate a printable Customer Account Statement PDF."""
    buf = BytesIO()
    accent = _safe_hex_color(getattr(settings, "pdf_accent_color", "#0f4c81"))
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=12 * mm, rightMargin=12 * mm, topMargin=12 * mm, bottomMargin=12 * mm)
    styles = getSampleStyleSheet()
    shop_name = getattr(settings, "shop_name", "") or "Workshop"

    elements: list[Any] = [
        Paragraph(f"<b>{shop_name}</b> — Customer Account Statement", ParagraphStyle("ST", parent=styles["Heading2"], textColor=accent)),
        Paragraph(
            f"<b>Customer:</b> {customer.name} | <b>Phone:</b> {customer.phone or '-'} | <b>GSTIN:</b> {customer.gstin or '-'}",
            styles["Normal"],
        ),
        Spacer(1, 4 * mm),
    ]

    summary_tbl = Table(
        [
            ["Total Billed", "Total Paid", "Pending Balance"],
            [_inr(total_billed), _inr(total_paid), _inr(pending_balance)],
        ],
        colWidths=[62 * mm, 62 * mm, 62 * mm],
    )
    summary_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), accent),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.extend([summary_tbl, Spacer(1, 5 * mm)])

    rows = [["Date", "Type", "Reference", "Description", "Debit", "Credit", "Balance"]]
    for entry in entries:
        rows.append(
            [
                entry["entry_date"].strftime("%d-%m-%Y"),
                entry["doc_type"].replace("_", " ").title(),
                entry["reference_no"],
                entry["description"][:42],
                f"{entry['debit']:,.2f}" if entry["debit"] else "-",
                f"{entry['credit']:,.2f}" if entry["credit"] else "-",
                f"{entry['running_balance']:,.2f}",
            ]
        )

    ledger_tbl = Table(rows, colWidths=[22 * mm, 22 * mm, 28 * mm, 48 * mm, 22 * mm, 22 * mm, 22 * mm], repeatRows=1)
    ledger_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (4, 1), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(ledger_tbl)
    doc.build(elements)
    return buf.getvalue()


def generate_sales_report_pdf(period_label: str, invoices: list[Any], settings: Any) -> bytes:
    """Generate a GST Sales Register summary PDF for CA review."""
    buf = BytesIO()
    accent = _safe_hex_color(getattr(settings, "pdf_accent_color", "#0f4c81"))
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=10 * mm, rightMargin=10 * mm, topMargin=12 * mm, bottomMargin=12 * mm)
    styles = getSampleStyleSheet()
    shop_name = getattr(settings, "shop_name", "") or "Workshop"

    elements: list[Any] = [
        Paragraph(f"<b>{shop_name}</b> — Sales Report ({period_label})", ParagraphStyle("SRT", parent=styles["Heading2"], textColor=accent)),
        Spacer(1, 4 * mm),
    ]

    rows = [["Date", "Invoice No", "Customer", "Vehicle", "Taxable", "CGST", "SGST", "IGST", "Total"]]
    tot_taxable = tot_cgst = tot_sgst = tot_igst = tot_grand = 0.0

    for inv in invoices:
        if inv.doc_type != "tax_invoice" or inv.status == "cancelled":
            continue
        tot_taxable += inv.taxable_amount
        tot_cgst += inv.cgst_amount
        tot_sgst += inv.sgst_amount
        tot_igst += inv.igst_amount
        tot_grand += inv.grand_total
        rows.append(
            [
                inv.issue_date.strftime("%d-%m-%y"),
                inv.invoice_no,
                inv.customer_name[:22],
                inv.vehicle_reg_no or "-",
                f"{inv.taxable_amount:,.2f}",
                f"{inv.cgst_amount:,.2f}",
                f"{inv.sgst_amount:,.2f}",
                f"{inv.igst_amount:,.2f}",
                f"{inv.grand_total:,.2f}",
            ]
        )

    rows.append(
        [
            "TOTAL",
            f"{len(rows) - 1} inv",
            "",
            "",
            f"{tot_taxable:,.2f}",
            f"{tot_cgst:,.2f}",
            f"{tot_sgst:,.2f}",
            f"{tot_igst:,.2f}",
            f"{tot_grand:,.2f}",
        ]
    )

    tbl = Table(rows, colWidths=[18 * mm, 24 * mm, 36 * mm, 24 * mm, 20 * mm, 16 * mm, 16 * mm, 16 * mm, 20 * mm], repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), accent),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("ALIGN", (4, 1), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#e2e8f0")),
                ("PADDING", (0, 0), (-1, -1), 3.5),
            ]
        )
    )
    elements.append(tbl)
    doc.build(elements)
    return buf.getvalue()