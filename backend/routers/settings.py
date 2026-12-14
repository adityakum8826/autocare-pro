"""Endpoints: business settings, logo upload, cloud/update config, and version info."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.core.config import (
    APP_DISPLAY_NAME,
    APP_NAME,
    APP_VERSION,
    BUILTIN_RELEASES,
    UPLOADS_DIR,
    ensure_directories,
    load_cloud_update_config,
    save_cloud_update_config,
)
from backend.core.database import get_db
from backend.models.settings import BusinessSettings
from backend.schemas.settings import (
    AppVersionOut,
    BusinessSettingsOut,
    BusinessSettingsUpdate,
    CloudUpdateConfigOut,
    CloudUpdateConfigUpdate,
)
from backend.services.gst_calculator import extract_state_code

router = APIRouter(prefix="/settings", tags=["Settings"])

ALLOWED_LOGO_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def mask_secret(value: str | None) -> str:
    """Return masked secret preview so API GET responses never expose raw credentials."""
    raw = (value or "").strip()
    if not raw:
        return ""
    if len(raw) <= 4:
        return "*" * len(raw)
    return f"{'*' * max(len(raw) - 4, 4)}{raw[-4:]}"


def get_or_create_settings(db: Session) -> BusinessSettings:
    """Fetch the single BusinessSettings row (id=1), creating a blank row if absent."""
    row = db.get(BusinessSettings, 1)
    if row is None:
        row = BusinessSettings(id=1)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def serialize_settings(row: BusinessSettings) -> BusinessSettingsOut:
    return BusinessSettingsOut(
        id=row.id,
        shop_name=row.shop_name,
        tagline=row.tagline,
        gstin=row.gstin,
        state_name=row.state_name,
        state_code=row.state_code,
        address=row.address,
        phone=row.phone,
        email=row.email,
        logo_path=row.logo_path,
        bank_name=row.bank_name,
        account_holder_name=row.account_holder_name,
        account_number=row.account_number,
        ifsc_code=row.ifsc_code,
        branch_name=row.branch_name,
        upi_id=row.upi_id,
        razorpay_key_id=row.razorpay_key_id,
        gmail_address=row.gmail_address,
        invoice_prefix=row.invoice_prefix,
        invoice_next_number=row.invoice_next_number,
        quotation_prefix=row.quotation_prefix,
        quotation_next_number=row.quotation_next_number,
        credit_note_prefix=row.credit_note_prefix,
        credit_note_next_number=row.credit_note_next_number,
        debit_note_prefix=row.debit_note_prefix,
        debit_note_next_number=row.debit_note_next_number,
        job_card_prefix=row.job_card_prefix,
        job_card_next_number=row.job_card_next_number,
        default_gst_rate=row.default_gst_rate,
        pdf_accent_color=row.pdf_accent_color,
        invoice_terms=row.invoice_terms,
        auto_backup_enabled=row.auto_backup_enabled,
        auto_backup_interval_days=row.auto_backup_interval_days,
        has_razorpay_secret=bool(row.razorpay_key_secret),
        razorpay_key_secret_masked=mask_secret(row.razorpay_key_secret),
        has_gmail_app_password=bool(row.gmail_app_password),
        gmail_app_password_masked=mask_secret(row.gmail_app_password),
        updated_at=row.updated_at,
    )


@router.get("", response_model=BusinessSettingsOut)
def read_settings(db: Session = Depends(get_db)) -> BusinessSettingsOut:
    """Get shop identity, GSTIN, Bank/UPI, invoice counters, and masked credentials."""
    row = get_or_create_settings(db)
    return serialize_settings(row)


@router.put("", response_model=BusinessSettingsOut)
def update_settings(
    payload: BusinessSettingsUpdate,
    db: Session = Depends(get_db),
) -> BusinessSettingsOut:
    """Update business profile, GST, Bank/UPI, Razorpay, Gmail SMTP, and numbering."""
    row = get_or_create_settings(db)
    updates = payload.model_dump(exclude_unset=True)

    # Preserve existing secrets if UI sends blank/masked placeholder
    for secret_field in ("razorpay_key_secret", "gmail_app_password"):
        if secret_field in updates:
            val = updates[secret_field]
            if val is None or val.startswith("****"):
                updates.pop(secret_field)

    if "gstin" in updates and updates["gstin"] is not None:
        updates["gstin"] = updates["gstin"].strip().upper()
        if not updates.get("state_code"):
            derived = extract_state_code(updates["gstin"], row.state_code)
            if derived:
                updates["state_code"] = derived

    for field, value in updates.items():
        if value is not None:
            setattr(row, field, value)

    db.commit()
    db.refresh(row)
    return serialize_settings(row)


@router.post("/logo", response_model=BusinessSettingsOut)
async def upload_logo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> BusinessSettingsOut:
    """Upload a shop logo into %APPDATA%\\AutoCarePro\\data\\uploads\\."""
    ensure_directories()
    suffix = Path(file.filename or "logo.png").suffix.lower()
    if suffix not in ALLOWED_LOGO_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported logo format. Allowed: {', '.join(sorted(ALLOWED_LOGO_EXTENSIONS))}",
        )
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Logo image must be under 5 MB.",
        )

    target = UPLOADS_DIR / f"shop_logo{suffix}"
    target.write_bytes(content)

    row = get_or_create_settings(db)
    row.logo_path = str(target)
    db.commit()
    db.refresh(row)
    return serialize_settings(row)


@router.get("/logo")
def get_logo_file(db: Session = Depends(get_db)) -> FileResponse:
    """Serve the saved shop logo file for UI previews."""
    row = get_or_create_settings(db)
    logo_file = Path(row.logo_path) if row.logo_path else None
    if not logo_file or not logo_file.exists() or not logo_file.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No shop logo uploaded.")
    return FileResponse(path=str(logo_file))


@router.get("/cloud-update", response_model=CloudUpdateConfigOut)
def read_cloud_update_config() -> CloudUpdateConfigOut:
    """Read Google Drive sync and GitHub release repository preferences."""
    return CloudUpdateConfigOut(**load_cloud_update_config())


@router.put("/cloud-update", response_model=CloudUpdateConfigOut)
def update_cloud_update_config(payload: CloudUpdateConfigUpdate) -> CloudUpdateConfigOut:
    """Save Google Drive sync and GitHub release repository preferences."""
    current = load_cloud_update_config()
    updates = payload.model_dump(exclude_unset=True)
    current.update(updates)
    saved = save_cloud_update_config(current)
    return CloudUpdateConfigOut(**saved)


@router.get("/version", response_model=AppVersionOut)
def read_app_version() -> AppVersionOut:
    """Return installed semantic version and built-in release timeline."""
    return AppVersionOut(
        app_name=APP_NAME,
        display_name=APP_DISPLAY_NAME,
        version=APP_VERSION,
        releases=BUILTIN_RELEASES,
    )