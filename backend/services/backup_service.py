"""Atomic sqlite3.backup(), SQLite integrity validation, Google Drive sync, and tiered resets."""

from __future__ import annotations

import shutil
import sqlite3
import string
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from backend.core.config import (
    APP_NAME,
    BACKUPS_DIR,
    CLOUD_UPDATE_CONFIG_PATH,
    DB_PATH,
    SECURITY_CONFIG_PATH,
    ensure_directories,
    load_cloud_update_config,
)
from backend.core.database import Base, engine, init_db
from backend.core.security import invalidate_all_sessions
from backend.models import (
    BackupLog,
    BusinessSettings,
    CatalogItem,
    CreditDebitNote,
    Customer,
    Expense,
    Invoice,
    InvoiceItem,
    InvoicePayment,
    JobCard,
    JobCardItem,
    ProductBundle,
    ProductBundleItem,
    Purchase,
    Vehicle,
)

SQLITE_HEADER = b"SQLite format 3\x00"


def _timestamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")


def detect_google_drive_folder() -> str:
    """Scan Windows drives D:\\ through Z:\\ for Google Drive for Desktop's 'My Drive'."""
    for letter in string.ascii_uppercase[3:]:  # D through Z
        candidate = Path(f"{letter}:\\My Drive")
        if candidate.exists() and candidate.is_dir():
            return str(candidate / f"{APP_NAME} Backups")
    return ""


def resolve_cloud_backup_dir() -> Path | None:
    """Return active Google Drive backup directory if configured or auto-detected."""
    cfg = load_cloud_update_config()
    custom_dir = (cfg.get("google_drive_folder") or "").strip()
    if custom_dir:
        return Path(custom_dir)
    detected = detect_google_drive_folder()
    return Path(detected) if detected else None


def validate_sqlite_file(file_path: Path) -> None:
    """Verify SQLite 16-byte magic header and run PRAGMA integrity_check."""
    if not file_path.exists() or not file_path.is_file():
        raise ValueError(f"Backup file not found: {file_path}")
    if file_path.stat().st_size < 100:
        raise ValueError("File is too small to be a valid SQLite database.")

    with file_path.open("rb") as f:
        header = f.read(16)
    if header != SQLITE_HEADER:
        raise ValueError("Invalid SQLite database header.")

    conn = sqlite3.connect(f"file:{file_path.as_posix()}?mode=ro", uri=True)
    try:
        row = conn.execute("PRAGMA integrity_check").fetchone()
        if not row or str(row[0]).lower() != "ok":
            raise ValueError(f"SQLite integrity check failed: {row}")
    finally:
        conn.close()


def _sqlite_atomic_copy(src: Path, dst: Path) -> None:
    """Create a consistent SQLite snapshot using sqlite3.Connection.backup()."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    src_conn = sqlite3.connect(str(src))
    dst_conn = sqlite3.connect(str(dst))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()


def _prune_cloud_snapshots(cloud_dir: Path, keep_latest: int = 20) -> None:
    """Retain only the newest N cloud snapshots to keep Drive clean."""
    snapshots = sorted(
        cloud_dir.glob("*.db"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for stale in snapshots[max(keep_latest, 1) :]:
        try:
            stale.unlink()
        except OSError:
            pass


def get_database_status(db: Session) -> dict[str, Any]:
    """Return SQLite path, size, per-table counts, last backup time, and Drive status."""
    ensure_directories()
    table_counts: dict[str, int] = {}
    for table_name, table_obj in sorted(Base.metadata.tables.items()):
        count = db.execute(select(func.count()).select_from(table_obj)).scalar_one()
        table_counts[table_name] = int(count)

    last_log = db.execute(
        select(BackupLog).order_by(BackupLog.created_at.desc()).limit(1)
    ).scalar_one_or_none()

    cfg = load_cloud_update_config()
    detected = detect_google_drive_folder()
    configured = (cfg.get("google_drive_folder") or "").strip()

    return {
        "db_path": str(DB_PATH),
        "size_bytes": DB_PATH.stat().st_size if DB_PATH.exists() else 0,
        "table_counts": table_counts,
        "last_backup_at": last_log.created_at if last_log else None,
        "google_drive_detected_path": detected,
        "google_drive_configured_path": configured or detected,
        "google_drive_enabled": bool(cfg.get("google_drive_enabled", False)),
        "auto_mirror_backups": bool(cfg.get("auto_mirror_backups", False)),
    }


def create_local_backup(
    db: Session,
    backup_type: str = "local",
    notes: str = "",
    mirror_to_drive: bool | None = None,
) -> BackupLog:
    """Take an atomic local backup snapshot and optionally mirror it to Google Drive."""
    ensure_directories()
    filename = f"{APP_NAME.lower()}_{backup_type}_{_timestamp()}.db"
    target = BACKUPS_DIR / filename

    _sqlite_atomic_copy(DB_PATH, target)
    validate_sqlite_file(target)

    size_bytes = target.stat().st_size
    log = BackupLog(
        filename=filename,
        path=str(target),
        size_bytes=size_bytes,
        backup_type=backup_type,
        status="success",
        notes=notes,
    )
    db.add(log)
    db.commit()
    db.refresh(log)

    cfg = load_cloud_update_config()
    should_mirror = mirror_to_drive if mirror_to_drive is not None else bool(cfg.get("auto_mirror_backups", False))
    if should_mirror and backup_type in {"local", "auto"}:
        cloud_dir = resolve_cloud_backup_dir()
        if cloud_dir:
            try:
                cloud_dir.mkdir(parents=True, exist_ok=True)
                cloud_target = cloud_dir / filename
                shutil.copy2(target, cloud_target)
                _prune_cloud_snapshots(cloud_dir, int(cfg.get("max_cloud_snapshots", 20)))
                cloud_log = BackupLog(
                    filename=filename,
                    path=str(cloud_target),
                    size_bytes=cloud_target.stat().st_size,
                    backup_type="google_drive",
                    status="success",
                    notes="Auto-mirrored from local backup",
                )
                db.add(cloud_log)
                db.commit()
            except Exception as exc:
                err_log = BackupLog(
                    filename=filename,
                    path=str(cloud_dir / filename),
                    size_bytes=0,
                    backup_type="google_drive",
                    status="failed",
                    notes=f"Auto-mirror failed: {exc}",
                )
                db.add(err_log)
                db.commit()

    return log


def push_snapshot_to_drive(db: Session) -> BackupLog:
    """Create a fresh atomic snapshot directly into the Google Drive backup folder."""
    cloud_dir = resolve_cloud_backup_dir()
    if not cloud_dir:
        raise ValueError("Google Drive folder not found. Install Google Drive for Desktop or set a custom folder.")

    cloud_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{APP_NAME.lower()}_cloud_{_timestamp()}.db"
    cloud_target = cloud_dir / filename

    # Snapshot to local temp first so live DB is never opened inside a cloud-synced folder
    staging = BACKUPS_DIR / f".staging_{filename}"
    try:
        _sqlite_atomic_copy(DB_PATH, staging)
        validate_sqlite_file(staging)
        shutil.copy2(staging, cloud_target)
    finally:
        if staging.exists():
            staging.unlink(missing_ok=True)

    cfg = load_cloud_update_config()
    _prune_cloud_snapshots(cloud_dir, int(cfg.get("max_cloud_snapshots", 20)))

    log = BackupLog(
        filename=filename,
        path=str(cloud_target),
        size_bytes=cloud_target.stat().st_size,
        backup_type="google_drive",
        status="success",
        notes="Manual Push Snapshot to Google Drive",
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


def list_drive_snapshots() -> list[dict[str, Any]]:
    """List available historical .db snapshots inside Google Drive backup folder."""
    cloud_dir = resolve_cloud_backup_dir()
    if not cloud_dir or not cloud_dir.exists():
        return []

    snapshots = sorted(
        cloud_dir.glob("*.db"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    items: list[dict[str, Any]] = []
    for snap in snapshots:
        stat = snap.stat()
        items.append(
            {
                "filename": snap.name,
                "path": str(snap),
                "size_bytes": stat.st_size,
                "modified_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
            }
        )
    return items


def restore_database_from_file(backup_path: str) -> dict[str, Any]:
    """Validate snapshot, create automatic pre_restore safety backup, and restore live DB."""
    source = Path(backup_path)
    validate_sqlite_file(source)

    ensure_directories()
    safety_name = f"{APP_NAME.lower()}_pre_restore_{_timestamp()}.db"
    safety_path = BACKUPS_DIR / safety_name

    # Stage source outside any cloud-synced folder before restoring
    staging = BACKUPS_DIR / f".restore_stage_{_timestamp()}.db"
    shutil.copy2(source, staging)

    try:
        validate_sqlite_file(staging)
        engine.dispose()
        if DB_PATH.exists():
            _sqlite_atomic_copy(DB_PATH, safety_path)
        _sqlite_atomic_copy(staging, DB_PATH)
        validate_sqlite_file(DB_PATH)
    finally:
        staging.unlink(missing_ok=True)
        engine.dispose()

    init_db()
    return {
        "restored_from": str(source),
        "pre_restore_backup": str(safety_path),
        "status": "restored",
    }


def reset_database(db: Session, tier: str, confirmation: str) -> dict[str, Any]:
    """Tiered database reset behind explicit RESET confirmation.

    Tiers:
      - transactions: Deletes invoices, payments, credit/debit notes, job cards, purchases, expenses.
      - business_data: Deletes transactions + customers, vehicles, catalog items, bundles. Keeps shop settings & security.
      - factory: Wipes all tables including business_settings + resets security & cloud configs.
    """
    if confirmation.strip() != "RESET":
        raise ValueError("Type exact word 'RESET' to confirm this destructive action.")

    # Always create a safety snapshot before wiping
    safety_log = create_local_backup(db, backup_type="pre_restore", notes=f"Pre-reset safety backup ({tier})", mirror_to_drive=False)

    transaction_models = [
        CreditDebitNote,
        InvoicePayment,
        InvoiceItem,
        JobCardItem,
        JobCard,
        Invoice,
        Purchase,
        Expense,
    ]
    master_models = [
        ProductBundleItem,
        ProductBundle,
        CatalogItem,
        Vehicle,
        Customer,
    ]

    for model in transaction_models:
        db.execute(delete(model))

    if tier in {"business_data", "factory"}:
        for model in master_models:
            db.execute(delete(model))

    if tier == "factory":
        db.execute(delete(BusinessSettings))
        db.execute(delete(BackupLog))

    # Reset counters on BusinessSettings if preserved
    if tier in {"transactions", "business_data"}:
        settings = db.get(BusinessSettings, 1)
        if settings:
            settings.invoice_next_number = 1001
            settings.quotation_next_number = 1001
            settings.credit_note_next_number = 1001
            settings.debit_note_next_number = 1001
            settings.job_card_next_number = 1001

    db.commit()

    if tier == "factory":
        SECURITY_CONFIG_PATH.unlink(missing_ok=True)
        CLOUD_UPDATE_CONFIG_PATH.unlink(missing_ok=True)
        invalidate_all_sessions()

    return {
        "tier": tier,
        "status": "reset_complete",
        "safety_backup": safety_log.path,
    }