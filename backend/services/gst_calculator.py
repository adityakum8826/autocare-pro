"""GST intra-state (CGST+SGST) vs inter-state (IGST), tax-inclusive reverse calc, Rule 88A & GSTR-1."""

from __future__ import annotations

from collections import defaultdict
from typing import Any


def round2(value: float) -> float:
    return round(float(value) + 1e-12, 2)


def extract_state_code(gstin: str = "", explicit_state_code: str = "") -> str:
    """Resolve 2-digit Indian GST state code from GSTIN prefix or explicit state code."""
    cleaned_gstin = (gstin or "").strip().upper()
    if len(cleaned_gstin) >= 2 and cleaned_gstin[:2].isdigit():
        return cleaned_gstin[:2]
    cleaned_code = (explicit_state_code or "").strip()
    if cleaned_code.isdigit():
        return cleaned_code.zfill(2)[:2]
    return ""


def detect_inter_state(
    business_gstin: str,
    business_state_code: str,
    customer_gstin: str,
    customer_state_code: str,
) -> tuple[bool, str]:
    """Compare shop state code vs customer state code to decide IGST vs CGST+SGST."""
    shop_state = extract_state_code(business_gstin, business_state_code)
    cust_state = extract_state_code(customer_gstin, customer_state_code)
    place_of_supply = cust_state or shop_state
    if not shop_state or not cust_state:
        return False, place_of_supply
    return (shop_state != cust_state), place_of_supply


def calculate_tax_split(
    taxable_amount: float,
    gst_rate: float,
    is_inter_state: bool,
) -> dict[str, float]:
    """Compute CGST/SGST or IGST amounts for a given taxable value and GST slab."""
    taxable = round2(max(taxable_amount, 0.0))
    rate = max(float(gst_rate), 0.0)
    total_tax = round2(taxable * rate / 100.0)

    if is_inter_state:
        cgst = 0.0
        sgst = 0.0
        igst = total_tax
    else:
        cgst = round2(total_tax / 2.0)
        sgst = round2(total_tax - cgst)
        igst = 0.0

    return {
        "taxable_value": taxable,
        "cgst_amount": cgst,
        "sgst_amount": sgst,
        "igst_amount": igst,
        "total_tax": round2(cgst + sgst + igst),
        "grand_total": round2(taxable + cgst + sgst + igst),
    }


def calculate_inclusive_tax_split(
    inclusive_total: float,
    gst_rate: float,
    is_inter_state: bool,
) -> dict[str, float]:
    """Reverse-calculate base taxable value and CGST/SGST/IGST when unit price already includes GST."""
    gross = round2(max(inclusive_total, 0.0))
    rate = max(float(gst_rate), 0.0)
    divisor = 1.0 + (rate / 100.0)
    taxable = round2(gross / divisor) if divisor > 0 else gross
    total_tax = round2(max(gross - taxable, 0.0))

    if is_inter_state:
        cgst = 0.0
        sgst = 0.0
        igst = total_tax
    else:
        cgst = round2(total_tax / 2.0)
        sgst = round2(total_tax - cgst)
        igst = 0.0

    return {
        "taxable_value": taxable,
        "cgst_amount": cgst,
        "sgst_amount": sgst,
        "igst_amount": igst,
        "total_tax": total_tax,
        "grand_total": gross,
    }


def calculate_invoice_totals(
    items: list[dict[str, Any]],
    is_inter_state: bool,
    invoice_discount: float = 0.0,
    tax_inclusive: bool = False,
) -> dict[str, Any]:
    """Calculate per-line taxable values, GST splits, round-off, and grand total (exclusive or inclusive)."""
    gross_lines: list[dict[str, Any]] = []
    subtotal = 0.0

    for item in items:
        qty = max(float(item.get("quantity", 1.0)), 0.0)
        unit_price = max(float(item.get("unit_price", 0.0)), 0.0)
        disc_pct = min(max(float(item.get("discount_percent", 0.0)), 0.0), 100.0)

        line_gross = round2(qty * unit_price)
        line_after_disc = round2(line_gross * (1.0 - disc_pct / 100.0))
        subtotal = round2(subtotal + line_after_disc)
        gross_lines.append({**item, "_base_amount": line_after_disc})

    clamped_discount = round2(min(max(float(invoice_discount), 0.0), subtotal))
    computed_items: list[dict[str, Any]] = []
    total_taxable = 0.0
    total_cgst = 0.0
    total_sgst = 0.0
    total_igst = 0.0

    for line in gross_lines:
        base_amt = line["_base_amount"]
        if subtotal > 0 and clamped_discount > 0:
            share = round2(clamped_discount * (base_amt / subtotal))
        else:
            share = 0.0
        net_amt = round2(max(base_amt - share, 0.0))
        rate = float(line.get("gst_rate", 18.0))

        if tax_inclusive:
            split = calculate_inclusive_tax_split(
                inclusive_total=net_amt,
                gst_rate=rate,
                is_inter_state=is_inter_state,
            )
        else:
            split = calculate_tax_split(
                taxable_amount=net_amt,
                gst_rate=rate,
                is_inter_state=is_inter_state,
            )

        total_taxable = round2(total_taxable + split["taxable_value"])
        total_cgst = round2(total_cgst + split["cgst_amount"])
        total_sgst = round2(total_sgst + split["sgst_amount"])
        total_igst = round2(total_igst + split["igst_amount"])

        cleaned = {k: v for k, v in line.items() if k != "_base_amount"}
        cleaned.update(
            {
                "taxable_value": split["taxable_value"],
                "cgst_amount": split["cgst_amount"],
                "sgst_amount": split["sgst_amount"],
                "igst_amount": split["igst_amount"],
                "line_total": split["grand_total"],
            }
        )
        computed_items.append(cleaned)

    raw_total = round2(total_taxable + total_cgst + total_sgst + total_igst)
    rounded_total = float(round(raw_total))
    round_off = round2(rounded_total - raw_total)

    return {
        "items": computed_items,
        "subtotal": subtotal,
        "discount_amount": clamped_discount,
        "taxable_amount": total_taxable,
        "cgst_amount": total_cgst,
        "sgst_amount": total_sgst,
        "igst_amount": total_igst,
        "round_off": round_off,
        "grand_total": round2(rounded_total),
    }


def calculate_rule_88a_setoff(
    output_igst: float,
    output_cgst: float,
    output_sgst: float,
    itc_igst: float,
    itc_cgst: float,
    itc_sgst: float,
) -> dict[str, Any]:
    """
    Apply Indian GST Rule 88A ITC utilization order:
    1. IGST ITC must be fully exhausted first: IGST -> CGST -> SGST.
    2. CGST ITC can offset CGST, then remaining IGST (never SGST).
    3. SGST ITC can offset SGST, then remaining IGST (never CGST).
    """
    rem_out_igst = round2(max(output_igst, 0.0))
    rem_out_cgst = round2(max(output_cgst, 0.0))
    rem_out_sgst = round2(max(output_sgst, 0.0))

    rem_itc_igst = round2(max(itc_igst, 0.0))
    rem_itc_cgst = round2(max(itc_cgst, 0.0))
    rem_itc_sgst = round2(max(itc_sgst, 0.0))

    igst_to_igst = min(rem_itc_igst, rem_out_igst)
    rem_itc_igst = round2(rem_itc_igst - igst_to_igst)
    rem_out_igst = round2(rem_out_igst - igst_to_igst)

    igst_to_cgst = min(rem_itc_igst, rem_out_cgst)
    rem_itc_igst = round2(rem_itc_igst - igst_to_cgst)
    rem_out_cgst = round2(rem_out_cgst - igst_to_cgst)

    igst_to_sgst = min(rem_itc_igst, rem_out_sgst)
    rem_itc_igst = round2(rem_itc_igst - igst_to_sgst)
    rem_out_sgst = round2(rem_out_sgst - igst_to_sgst)

    cgst_to_cgst = min(rem_itc_cgst, rem_out_cgst)
    rem_itc_cgst = round2(rem_itc_cgst - cgst_to_cgst)
    rem_out_cgst = round2(rem_out_cgst - cgst_to_cgst)

    cgst_to_igst = min(rem_itc_cgst, rem_out_igst)
    rem_itc_cgst = round2(rem_itc_cgst - cgst_to_igst)
    rem_out_igst = round2(rem_out_igst - cgst_to_igst)

    sgst_to_sgst = min(rem_itc_sgst, rem_out_sgst)
    rem_itc_sgst = round2(rem_itc_sgst - sgst_to_sgst)
    rem_out_sgst = round2(rem_out_sgst - sgst_to_sgst)

    sgst_to_igst = min(rem_itc_sgst, rem_out_igst)
    rem_itc_sgst = round2(rem_itc_sgst - sgst_to_igst)
    rem_out_igst = round2(rem_out_igst - sgst_to_igst)

    return {
        "setoff_breakdown": {
            "igst_used_for_igst": round2(igst_to_igst),
            "igst_used_for_cgst": round2(igst_to_cgst),
            "igst_used_for_sgst": round2(igst_to_sgst),
            "cgst_used_for_cgst": round2(cgst_to_cgst),
            "cgst_used_for_igst": round2(cgst_to_igst),
            "sgst_used_for_sgst": round2(sgst_to_sgst),
            "sgst_used_for_igst": round2(sgst_to_igst),
        },
        "net_cash_igst": rem_out_igst,
        "net_cash_cgst": rem_out_cgst,
        "net_cash_sgst": rem_out_sgst,
        "total_net_cash_payable": round2(rem_out_igst + rem_out_cgst + rem_out_sgst),
        "closing_itc_igst": rem_itc_igst,
        "closing_itc_cgst": rem_itc_cgst,
        "closing_itc_sgst": rem_itc_sgst,
    }


def build_gstr1_json(
    gstin: str,
    filing_period_mmyyyy: str,
    invoices: list[Any],
    credit_debit_notes: list[Any],
) -> dict[str, Any]:
    """Generate GST portal-compatible GSTR-1 JSON (B2B, B2CL, B2CS, CDNR, HSN summary)."""
    b2b_map: dict[str, list[dict[str, Any]]] = defaultdict(list)
    b2cl_map: dict[str, list[dict[str, Any]]] = defaultdict(list)
    b2cs_map: dict[tuple[str, float, str], dict[str, float]] = {}
    cdnr_map: dict[str, list[dict[str, Any]]] = defaultdict(list)
    hsn_map: dict[tuple[str, str, float], dict[str, Any]] = {}

    for inv in invoices:
        if inv.doc_type != "tax_invoice" or inv.status == "cancelled":
            continue

        pos = inv.place_of_supply_code or extract_state_code(inv.customer_gstin, inv.customer_state_code) or "00"
        inv_date_str = inv.issue_date.strftime("%d-%m-%Y")
        cust_gstin = (inv.customer_gstin or "").strip().upper()

        rate_buckets: dict[float, dict[str, float]] = defaultdict(
            lambda: {"txval": 0.0, "camt": 0.0, "samt": 0.0, "iamt": 0.0}
        )
        for line in inv.items:
            rate = float(line.gst_rate)
            rate_buckets[rate]["txval"] = round2(rate_buckets[rate]["txval"] + line.taxable_value)
            rate_buckets[rate]["camt"] = round2(rate_buckets[rate]["camt"] + line.cgst_amount)
            rate_buckets[rate]["samt"] = round2(rate_buckets[rate]["samt"] + line.sgst_amount)
            rate_buckets[rate]["iamt"] = round2(rate_buckets[rate]["iamt"] + line.igst_amount)

            hsn_key = (line.hsn_sac or "87141090", line.unit or "PCS", rate)
            if hsn_key not in hsn_map:
                hsn_map[hsn_key] = {
                    "hsn_sc": hsn_key[0],
                    "desc": line.item_name[:30],
                    "uqc": hsn_key[1],
                    "qty": 0.0,
                    "rt": rate,
                    "txval": 0.0,
                    "iamt": 0.0,
                    "camt": 0.0,
                    "samt": 0.0,
                    "csamt": 0.0,
                }
            hsn_map[hsn_key]["qty"] = round2(hsn_map[hsn_key]["qty"] + line.quantity)
            hsn_map[hsn_key]["txval"] = round2(hsn_map[hsn_key]["txval"] + line.taxable_value)
            hsn_map[hsn_key]["iamt"] = round2(hsn_map[hsn_key]["iamt"] + line.igst_amount)
            hsn_map[hsn_key]["camt"] = round2(hsn_map[hsn_key]["camt"] + line.cgst_amount)
            hsn_map[hsn_key]["samt"] = round2(hsn_map[hsn_key]["samt"] + line.sgst_amount)

        itms_payload = []
        for idx, (rate, vals) in enumerate(sorted(rate_buckets.items()), start=1):
            itm_det: dict[str, Any] = {"rt": rate, "txval": vals["txval"], "csamt": 0.0}
            if inv.is_inter_state:
                itm_det["iamt"] = vals["iamt"]
            else:
                itm_det["camt"] = vals["camt"]
                itm_det["samt"] = vals["samt"]
            itms_payload.append({"num": idx * 100 + int(rate), "itm_det": itm_det})

        if len(cust_gstin) == 15:
            b2b_map[cust_gstin].append(
                {
                    "inum": inv.invoice_no,
                    "idt": inv_date_str,
                    "val": round2(inv.grand_total),
                    "pos": pos,
                    "rchrg": "N",
                    "inv_typ": "R",
                    "itms": itms_payload,
                }
            )
        elif inv.is_inter_state and inv.grand_total > 250000.0:
            b2cl_map[pos].append(
                {
                    "inum": inv.invoice_no,
                    "idt": inv_date_str,
                    "val": round2(inv.grand_total),
                    "itms": itms_payload,
                }
            )
        else:
            sply_ty = "INTER" if inv.is_inter_state else "INTRA"
            for rate, vals in rate_buckets.items():
                key = (pos, rate, sply_ty)
                if key not in b2cs_map:
                    b2cs_map[key] = {"txval": 0.0, "camt": 0.0, "samt": 0.0, "iamt": 0.0}
                b2cs_map[key]["txval"] = round2(b2cs_map[key]["txval"] + vals["txval"])
                b2cs_map[key]["camt"] = round2(b2cs_map[key]["camt"] + vals["camt"])
                b2cs_map[key]["samt"] = round2(b2cs_map[key]["samt"] + vals["samt"])
                b2cs_map[key]["iamt"] = round2(b2cs_map[key]["iamt"] + vals["iamt"])

    for note in credit_debit_notes:
        orig = note.original_invoice
        if not orig:
            continue
        cust_gstin = (orig.customer_gstin or "").strip().upper()
        if len(cust_gstin) != 15:
            continue
        pos = orig.place_of_supply_code or "00"
        ntty = "C" if note.note_type == "credit_note" else "D"
        itm_det: dict[str, Any] = {
            "rt": float(note.gst_rate),
            "txval": round2(note.taxable_amount),
            "csamt": 0.0,
        }
        if orig.is_inter_state:
            itm_det["iamt"] = round2(note.igst_amount)
        else:
            itm_det["camt"] = round2(note.cgst_amount)
            itm_det["samt"] = round2(note.sgst_amount)

        cdnr_map[cust_gstin].append(
            {
                "ntty": ntty,
                "nt_num": note.note_no,
                "nt_dt": note.issue_date.strftime("%d-%m-%Y"),
                "val": round2(note.grand_total),
                "pos": pos,
                "rchrg": "N",
                "inv_typ": "R",
                "itms": [{"num": 1, "itm_det": itm_det}],
            }
        )

    b2cs_list = []
    for (pos, rate, sply_ty), vals in sorted(b2cs_map.items()):
        row: dict[str, Any] = {
            "sply_ty": sply_ty,
            "pos": pos,
            "typ": "OE",
            "rt": rate,
            "txval": vals["txval"],
            "csamt": 0.0,
        }
        if sply_ty == "INTER":
            row["iamt"] = vals["iamt"]
        else:
            row["camt"] = vals["camt"]
            row["samt"] = vals["samt"]
        b2cs_list.append(row)

    hsn_data = []
    for idx, row in enumerate(hsn_map.values(), start=1):
        hsn_data.append({"num": idx, **row})

    return {
        "gstin": (gstin or "").strip().upper(),
        "fp": filing_period_mmyyyy,
        "version": "GST3.1.6",
        "hash": "hash",
        "b2b": [{"ctin": ctin, "inv": invs} for ctin, invs in sorted(b2b_map.items())],
        "b2cl": [{"pos": pos, "inv": invs} for pos, invs in sorted(b2cl_map.items())],
        "b2cs": b2cs_list,
        "cdnr": [{"ctin": ctin, "nt": notes} for ctin, notes in sorted(cdnr_map.items())],
        "hsn": {"data": hsn_data},
    }