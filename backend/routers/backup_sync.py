"""Endpoints: local SQLite snapshots, restore validation, tiered resets, and Google Drive Push/Pull."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.core.config import BACKUPS_DIR, ensure_directories
from backend.core.database import get_db
from backend.models.backup import BackupLog
from backend.schemas.report import (
    BackupLogOut,
    CloudSnapshotItem,
    DatabaseStatusOut,
    ResetDatabaseIn,
    RestoreBackupIn,
)
from backend.services import backup_service

router = APIRouter(prefix="/backups", tags=["Database & Cloud Sync"])


@router.get("/status", response_model=DatabaseStatusOut)
def get_db_status(db: Session = Depends(get_db)) -> DatabaseStatusOut:
    """Return SQLite path, size, table counts, last backup time, and detected Google Drive path."""
    return DatabaseStatusOut(**backup_service.get_database_status(db))


@router.get("/logs", response_model=list[BackupLogOut])
def list_backup_logs(db: Session = Depends(get_db)) -> list[BackupLogOut]:
    logs = db.execute(select(BackupLog).order_by(BackupLog.created_at.desc()).limit(50)).scalars().all()
    return [BackupLogOut.model_validate(row) for row in logs]


@router.post("/local", response_model=BackupLogOut)
def create_local_snapshot(
    notes: str = "Manual local backup",
    db: Session = Depends(get_db),
) -> BackupLogOut:
    """Create an atomic SQLite snapshot via sqlite3.backup() and auto-mirror to Drive if enabled."""
    try:
        log = backup_service.create_local_backup(db, backup_type="local", notes=notes)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc
    return BackupLogOut.model_validate(log)


@router.get("/download/{log_id}")
def download_backup_snapshot(log_id: int, db: Session = Depends(get_db)) -> FileResponse:
    log = db.get(BackupLog, log_id)
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup log not found.")
    file_path = Path(log.path)
    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file no longer exists on disk.")
    return FileResponse(
        path=str(file_path),
        filename=log.filename,
        media_type="application/octet-stream",
    )


@router.post("/restore")
def restore_from_path(payload: RestoreBackupIn) -> dict:
    """Validate SQLite header & PRAGMA integrity_check, save pre_restore backup, and restore."""
    try:
        return backup_service.restore_database_from_file(payload.backup_path)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc


@router.post("/restore-upload")
async def restore_from_uploaded_file(file: UploadFile = File(...)) -> dict:
    """Upload an external .db backup snapshot, validate it, and restore atomically."""
    ensure_directories()
    content = await file.read()
    if len(content) < 100:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is not a valid SQLite DB.")

    temp_upload = BACKUPS_DIR / f".upload_restore_{Path(file.filename or 'backup.db').name}"
    temp_upload.write_bytes(content)
    try:
        return backup_service.restore_database_from_file(str(temp_upload))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    finally:
        temp_upload.unlink(missing_ok=True)


@router.post("/reset")
def reset_database(payload: ResetDatabaseIn, db: Session = Depends(get_db)) -> dict:
    """Tiered database reset (transactions / business_data / factory) requiring exact 'RESET' confirmation."""
    try:
        return backup_service.reset_database(db, tier=payload.tier, confirmation=payload.confirmation)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


# --- Google Drive Cloud Sync (15 GB Free via Google Drive for Desktop) ---


@router.post("/cloud/push", response_model=BackupLogOut)
def push_to_google_drive(db: Session = Depends(get_db)) -> BackupLogOut:
    try:
        log = backup_service.push_snapshot_to_drive(db)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc
    return BackupLogOut.model_validate(log)


@router.get("/cloud/snapshots", response_model=list[CloudSnapshotItem])
def list_google_drive_snapshots() -> list[CloudSnapshotItem]:
    return [CloudSnapshotItem(**item) for item in backup_service.list_drive_snapshots()]


@router.post("/cloud/pull-latest")
def pull_latest_from_google_drive() -> dict:
    snapshots = backup_service.list_drive_snapshots()
    if not snapshots:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No database snapshots found in your Google Drive backup folder.",
        )
    latest = snapshots[0]
    try:
        return backup_service.restore_database_from_file(latest["path"])
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc