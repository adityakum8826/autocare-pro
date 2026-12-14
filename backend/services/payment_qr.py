"""On-screen UPI Payment QR builder and optional Razorpay Dynamic QR creation/polling."""

from __future__ import annotations

import base64
from typing import Any
from urllib.parse import quote

import httpx
from reportlab.graphics import renderSVG
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing


def build_upi_uri(
    upi_id: str,
    payee_name: str,
    amount: float,
    invoice_no: str,
) -> str:
    """Construct a standard NPCI UPI deep-link URI for on-screen QR collection."""
    cleaned_upi = upi_id.strip()
    if not cleaned_upi or "@" not in cleaned_upi:
        raise ValueError("Configure a valid shop UPI ID in Settings before generating a UPI QR.")

    pn = quote((payee_name or "Workshop").strip())
    tn = quote(f"Payment for {invoice_no}")
    tr = quote(invoice_no)
    am = f"{float(amount):.2f}"
    return f"upi://pay?pa={quote(cleaned_upi)}&pn={pn}&am={am}&cu=INR&tn={tn}&tr={tr}"


def render_qr_svg_data_uri(payload: str, size: int = 240) -> str:
    """Render any QR string as a crisp pure-Python SVG data URI (no native Cairo DLLs needed)."""
    qr_widget = qr.QrCodeWidget(payload)
    bounds = qr_widget.getBounds()
    w = bounds[2] - bounds[0]
    h = bounds[3] - bounds[1]
    drawing = Drawing(size, size, transform=[size / w, 0, 0, size / h, 0, 0])
    drawing.add(qr_widget)
    svg_str = renderSVG.drawToString(drawing)
    encoded = base64.b64encode(svg_str.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


def create_upi_payment_qr(
    settings: Any,
    invoice_id: int,
    invoice_no: str,
    amount: float,
) -> dict[str, Any]:
    """Generate a free static/amount-locked UPI QR popup payload."""
    upi_uri = build_upi_uri(
        upi_id=getattr(settings, "upi_id", ""),
        payee_name=getattr(settings, "shop_name", ""),
        amount=amount,
        invoice_no=invoice_no,
    )
    qr_data_uri = render_qr_svg_data_uri(upi_uri)
    return {
        "provider": "upi",
        "invoice_id": invoice_id,
        "invoice_no": invoice_no,
        "amount": round(float(amount), 2),
        "upi_uri": upi_uri,
        "qr_image_base64": qr_data_uri,
        "razorpay_qr_id": "",
        "status": "active",
        "message": "Scan with any UPI app and record payment once received.",
    }


def create_razorpay_dynamic_qr(
    settings: Any,
    invoice_id: int,
    invoice_no: str,
    customer_name: str,
    amount: float,
) -> dict[str, Any]:
    """Create a single-use Razorpay Dynamic UPI QR Code via api.razorpay.com."""
    key_id = (getattr(settings, "razorpay_key_id", "") or "").strip()
    key_secret = (getattr(settings, "razorpay_key_secret", "") or "").strip()
    if not key_id or not key_secret:
        raise ValueError("Configure Razorpay Key ID and Key Secret in Settings first.")

    paise = int(round(float(amount) * 100))
    if paise <= 0:
        raise ValueError("Payment amount must be greater than zero.")

    payload = {
        "type": "upi_qr",
        "name": (getattr(settings, "shop_name", "") or "Workshop")[:80],
        "usage": "single_use",
        "fixed_amount": True,
        "payment_amount": paise,
        "description": f"Invoice {invoice_no} ({customer_name[:40]})",
        "notes": {"invoice_no": invoice_no, "invoice_id": str(invoice_id)},
    }

    with httpx.Client(timeout=20.0) as client:
        resp = client.post(
            "https://api.razorpay.com/v1/payments/qr_codes",
            auth=(key_id, key_secret),
            json=payload,
        )
        if resp.status_code >= 400:
            detail = resp.text[:240]
            raise ValueError(f"Razorpay QR creation failed ({resp.status_code}): {detail}")
        data = resp.json()

    qr_id = data.get("id", "")
    image_url = data.get("image_url", "")
    qr_data_uri = image_url
    if image_url:
        try:
            with httpx.Client(timeout=15.0) as client:
                img_resp = client.get(image_url)
                if img_resp.status_code == 200:
                    ctype = img_resp.headers.get("content-type", "image/png")
                    b64 = base64.b64encode(img_resp.content).decode("ascii")
                    qr_data_uri = f"data:{ctype};base64,{b64}"
        except Exception:
            pass

    return {
        "provider": "razorpay",
        "invoice_id": invoice_id,
        "invoice_no": invoice_no,
        "amount": round(float(amount), 2),
        "upi_uri": image_url,
        "qr_image_base64": qr_data_uri,
        "razorpay_qr_id": qr_id,
        "status": data.get("status", "active"),
        "message": "Auto-polling Razorpay for incoming payment confirmation.",
    }


def poll_razorpay_qr_status(settings: Any, razorpay_qr_id: str) -> dict[str, Any]:
    """Check whether a Razorpay Dynamic QR Code has been paid."""
    key_id = (getattr(settings, "razorpay_key_id", "") or "").strip()
    key_secret = (getattr(settings, "razorpay_key_secret", "") or "").strip()
    if not key_id or not key_secret:
        raise ValueError("Razorpay credentials are not configured.")

    with httpx.Client(timeout=15.0) as client:
        resp = client.get(
            f"https://api.razorpay.com/v1/payments/qr_codes/{razorpay_qr_id}",
            auth=(key_id, key_secret),
        )
        if resp.status_code >= 400:
            raise ValueError(f"Razorpay status poll failed ({resp.status_code}): {resp.text[:200]}")
        data = resp.json()

    received_paise = int(data.get("payments_amount_received", 0) or 0)
    payments_count = int(data.get("payments_count_received", 0) or 0)
    paid = payments_count > 0 and received_paise > 0

    return {
        "razorpay_qr_id": razorpay_qr_id,
        "status": data.get("status", "active"),
        "paid": paid,
        "amount_received": round(received_paise / 100.0, 2),
        "payments_count": payments_count,
    }