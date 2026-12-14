"""Gmail SMTP (port 465 SSL) PDF invoice delivery using user-supplied 16-char Google App Password."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage
from typing import Any


def send_invoice_email(
    settings: Any,
    recipient_email: str,
    invoice_no: str,
    pdf_bytes: bytes,
    subject: str | None = None,
    message: str | None = None,
) -> dict[str, Any]:
    """Send a PDF invoice attachment via Gmail SSL SMTP (smtp.gmail.com:465)."""
    sender = (getattr(settings, "gmail_address", "") or "").strip()
    app_password = (getattr(settings, "gmail_app_password", "") or "").replace(" ", "").strip()
    shop_name = (getattr(settings, "shop_name", "") or "AutoCare Pro").strip()

    if not sender or not app_password:
        raise ValueError("Configure Gmail address and 16-character Google App Password in Settings first.")

    recipient = recipient_email.strip()
    if "@" not in recipient:
        raise ValueError("Invalid recipient email address.")

    msg = EmailMessage()
    msg["From"] = f"{shop_name} <{sender}>"
    msg["To"] = recipient
    msg["Subject"] = subject or f"Invoice {invoice_no} from {shop_name}"

    body = message or (
        f"Hello,\n\n"
        f"Please find attached your invoice {invoice_no} from {shop_name}.\n\n"
        f"Thank you for your business!"
    )
    msg.set_content(body)
    msg.add_attachment(
        pdf_bytes,
        maintype="application",
        subtype="pdf",
        filename=f"{invoice_no}.pdf",
    )

    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=20) as smtp:
        smtp.login(sender, app_password)
        smtp.send_message(msg)

    return {"sent": True, "recipient": recipient, "invoice_no": invoice_no}