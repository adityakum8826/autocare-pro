"""openpyxl bulk catalog import/export, CSV sync, auto-category rules, and Excel sales reports."""

from __future__ import annotations

import csv
import re
from io import BytesIO, StringIO
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill

AUTO_CATEGORY_PATTERNS: list[tuple[str, re.Pattern[str], str]] = [
    ("SRV", re.compile(r"\b(labour|labor|service|wash|tuning|repair|overhaul|charge|inspection|alignment)\b", re.I), "998729"),
    ("OIL", re.compile(r"\b(oil|lube|lubricant|coolant|grease|brake fluid|10w|20w|5w|fork oil)\b", re.I), "27101980"),
    ("TYR", re.compile(r"\b(tyre|tire|tube|rim|alloy|valve|puncture)\b", re.I), "40114010"),
    ("ELC", re.compile(r"\b(battery|spark plug|coil|relay|horn|bulb|led|headlight|wiring|stator|starter|cdi|fuse)\b", re.I), "85071000"),
    ("BRK", re.compile(r"\b(brake|pad|shoe|disc|caliper|clutch|plate|cable|lever|drum)\b", re.I), "87141090"),
    ("FLT", re.compile(r"\b(filter|air filter|oil filter|fuel filter|cable|throttle|choke|hose|pipe)\b", re.I), "87141090"),
    ("BDY", re.compile(r"\b(visor|mudguard|mirror|indicator|seat|bumper|panel|fender|cover|handle|grip|stand)\b", re.I), "87141090"),
    ("ENG", re.compile(r"\b(piston|cylinder|chain|sprocket|bearing|gasket|carburetor|injector|valve|crank|belt|roller)\b", re.I), "87141090"),
]

VALID_GST_RATES = {0.0, 5.0, 12.0, 18.0, 28.0}

CATALOG_HEADERS = [
    "SKU",
    "Name",
    "Type",
    "Category",
    "HSN_SAC",
    "Unit",
    "Purchase_Price",
    "Selling_Price",
    "GST_Rate",
    "Warranty_Months",
    "Stock_Qty",
    "Low_Stock_Threshold",
    "Description",
]


def detect_category_and_hsn(name: str, item_type: str = "part") -> tuple[str, str]:
    """Infer automobile/bike spare part category and default HSN/SAC from item name."""
    if item_type == "service":
        return "SRV", "998729"
    for cat_code, pattern, default_hsn in AUTO_CATEGORY_PATTERNS:
        if pattern.search(name or ""):
            return cat_code, default_hsn
    return "ENG", "87141090"


def _to_float(val: Any, default: float = 0.0) -> float:
    try:
        if val is None or str(val).strip() == "":
            return default
        return float(str(val).replace(",", "").strip())
    except ValueError:
        return default


def _to_int(val: Any, default: int = 0) -> int:
    return int(round(_to_float(val, float(default))))


def export_catalog_excel(items: list[Any]) -> bytes:
    """Export all catalog items to a formatted .xlsx workbook."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Spare Parts Catalog"

    header_fill = PatternFill(start_color="0F4C81", end_color="0F4C81", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    ws.append(CATALOG_HEADERS)
    for col_idx in range(1, len(CATALOG_HEADERS) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    for item in items:
        ws.append(
            [
                item.sku,
                item.name,
                item.item_type,
                item.category,
                item.hsn_sac,
                item.unit,
                item.purchase_price,
                item.selling_price,
                item.gst_rate,
                item.warranty_months,
                item.stock_qty,
                item.low_stock_threshold,
                item.description,
            ]
        )

    widths = [18, 34, 10, 12, 14, 10, 15, 15, 10, 16, 12, 18, 36]
    for idx, width in enumerate(widths, start=1):
        ws.column_dimensions[ws.cell(row=1, column=idx).column_letter].width = width

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_catalog_csv(items: list[Any]) -> bytes:
    """Export all catalog items to UTF-8 CSV."""
    output = StringIO()
    writer = csv.writer(output)
    writer.writerow(CATALOG_HEADERS)
    for item in items:
        writer.writerow(
            [
                item.sku,
                item.name,
                item.item_type,
                item.category,
                item.hsn_sac,
                item.unit,
                item.purchase_price,
                item.selling_price,
                item.gst_rate,
                item.warranty_months,
                item.stock_qty,
                item.low_stock_threshold,
                item.description,
            ]
        )
    return output.getvalue().encode("utf-8-sig")


def parse_catalog_upload(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse an uploaded .xlsx or .csv file into normalized catalog item dicts."""
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    raw_rows: list[dict[str, Any]] = []

    if ext == "csv":
        text = content.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(StringIO(text))
        for row in reader:
            raw_rows.append({(k or "").strip().lower(): v for k, v in row.items()})
    elif ext in {"xlsx", "xlsm"}:
        wb = load_workbook(BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        rows_iter = ws.iter_rows(values_only=True)
        try:
            headers = [str(h or "").strip().lower() for h in next(rows_iter)]
        except StopIteration:
            return []
        for values in rows_iter:
            if not any(values):
                continue
            raw_rows.append({headers[i]: values[i] for i in range(min(len(headers), len(values)))})
        wb.close()
    else:
        raise ValueError("Unsupported file format. Upload .xlsx or .csv.")

    parsed: list[dict[str, Any]] = []
    for idx, row in enumerate(raw_rows, start=1):
        name = str(row.get("name") or row.get("item_name") or row.get("part_name") or "").strip()
        if not name:
            continue

        item_type = str(row.get("type") or row.get("item_type") or "part").strip().lower()
        if item_type not in {"part", "service"}:
            item_type = "part"

        auto_cat, auto_hsn = detect_category_and_hsn(name, item_type)
        category = str(row.get("category") or auto_cat).strip().upper()[:30] or auto_cat
        hsn_sac = str(row.get("hsn_sac") or row.get("hsn") or auto_hsn).strip() or auto_hsn

        sku = str(row.get("sku") or row.get("code") or "").strip().upper()
        if not sku:
            slug = re.sub(r"[^A-Z0-9]+", "", name.upper())[:6] or "ITEM"
            sku = f"{category}-{slug}-{idx:03d}"

        gst_rate = _to_float(row.get("gst_rate") or row.get("gst"), 18.0)
        if gst_rate not in VALID_GST_RATES:
            gst_rate = 18.0

        parsed.append(
            {
                "sku": sku,
                "name": name,
                "item_type": item_type,
                "category": category,
                "hsn_sac": hsn_sac,
                "unit": str(row.get("unit") or row.get("uqc") or "PCS").strip().upper()[:15] or "PCS",
                "purchase_price": max(_to_float(row.get("purchase_price") or row.get("cost"), 0.0), 0.0),
                "selling_price": max(_to_float(row.get("selling_price") or row.get("price"), 0.0), 0.0),
                "gst_rate": gst_rate,
                "warranty_months": max(_to_int(row.get("warranty_months") or row.get("warranty"), 0), 0),
                "stock_qty": max(_to_float(row.get("stock_qty") or row.get("stock") or row.get("qty"), 0.0), 0.0),
                "low_stock_threshold": max(_to_float(row.get("low_stock_threshold") or row.get("min_stock"), 5.0), 0.0),
                "description": str(row.get("description") or "").strip(),
            }
        )

    return parsed


def export_sales_report_excel(
    period_label: str,
    invoices: list[Any],
    purchases: list[Any],
    expenses: list[Any],
) -> bytes:
    """Create a multi-sheet CA-ready Excel workbook (Sales, Purchases ITC, Expenses)."""
    wb = Workbook()
    header_fill = PatternFill(start_color="0F4C81", end_color="0F4C81", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    # Sheet 1: Sales Register
    ws_sales = wb.active
    ws_sales.title = "Sales Register"
    sales_headers = [
        "Date",
        "Invoice No",
        "Customer",
        "Customer GSTIN",
        "Vehicle Reg",
        "Supply Type",
        "Taxable Value",
        "CGST",
        "SGST",
        "IGST",
        "Grand Total",
        "Paid",
        "Balance",
        "Status",
    ]
    ws_sales.append(sales_headers)
    for col in range(1, len(sales_headers) + 1):
        c = ws_sales.cell(row=1, column=col)
        c.fill = header_fill
        c.font = header_font

    for inv in invoices:
        if inv.doc_type != "tax_invoice" or inv.status == "cancelled":
            continue
        ws_sales.append(
            [
                inv.issue_date.strftime("%Y-%m-%d"),
                inv.invoice_no,
                inv.customer_name,
                inv.customer_gstin,
                inv.vehicle_reg_no,
                "IGST" if inv.is_inter_state else "CGST+SGST",
                inv.taxable_amount,
                inv.cgst_amount,
                inv.sgst_amount,
                inv.igst_amount,
                inv.grand_total,
                inv.amount_paid,
                inv.balance_due,
                inv.status,
            ]
        )

    # Sheet 2: Purchases (ITC)
    ws_pur = wb.create_sheet("Purchases ITC")
    pur_headers = [
        "Bill Date",
        "Bill No",
        "Supplier",
        "Supplier GSTIN",
        "Taxable",
        "CGST",
        "SGST",
        "IGST",
        "Total",
        "ITC Eligible",
        "GSTR-2B Reconciled",
    ]
    ws_pur.append(pur_headers)
    for col in range(1, len(pur_headers) + 1):
        c = ws_pur.cell(row=1, column=col)
        c.fill = header_fill
        c.font = header_font

    for p in purchases:
        ws_pur.append(
            [
                p.bill_date.strftime("%Y-%m-%d"),
                p.bill_no,
                p.supplier_name,
                p.supplier_gstin,
                p.taxable_amount,
                p.cgst_amount,
                p.sgst_amount,
                p.igst_amount,
                p.total_amount,
                "Yes" if p.itc_eligible else "No",
                "Yes" if p.reconciled_gstr2b else "No",
            ]
        )

    # Sheet 3: Operating Expenses
    ws_exp = wb.create_sheet("Operating Expenses")
    exp_headers = ["Date", "Title", "Category", "Method", "Reference", "Amount", "Notes"]
    ws_exp.append(exp_headers)
    for col in range(1, len(exp_headers) + 1):
        c = ws_exp.cell(row=1, column=col)
        c.fill = header_fill
        c.font = header_font

    for e in expenses:
        ws_exp.append(
            [
                e.expense_date.strftime("%Y-%m-%d"),
                e.title,
                e.category,
                e.payment_method,
                e.reference_no,
                e.amount,
                e.notes,
            ]
        )

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()