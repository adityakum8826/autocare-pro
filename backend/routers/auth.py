"""Endpoints: Single-Admin login, lock/unlock, password & offline recovery."""

from __future__ import annotations

from fastapi import APIRouter, Header, HTTPException, status

from backend.core import security
from backend.schemas.auth import (
    AdminLoginIn,
    AdminLoginOut,
    AdminSetupIn,
    AdminSetupOut,
    ChangePasswordIn,
    LockPreferencesIn,
    RecoveryResetIn,
    SecurityAnswerResetIn,
    SecurityStatusOut,
)

router = APIRouter(prefix="/auth", tags=["Auth & Security"])


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


def require_admin(authorization: str | None = Header(default=None)) -> bool:
    """Dependency enforcing the Single-Admin desktop session when App Lock is enabled."""
    token = _extract_bearer(authorization)
    if not security.validate_session_token(token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Application is locked. Please unlock with the Admin password.",
        )
    return True


@router.get("/status", response_model=SecurityStatusOut)
def get_security_status() -> SecurityStatusOut:
    """Return non-secret Admin Lock status for startup and Settings UI."""
    return SecurityStatusOut(**security.get_public_security_status())


@router.get("/verify")
def verify_session(authorization: str | None = Header(default=None)) -> dict[str, bool]:
    """Check whether the current session token is valid (or lock is disabled)."""
    token = _extract_bearer(authorization)
    return {
        "authenticated": security.validate_session_token(token),
        "lock_enabled": bool(security.load_security_config().get("lock_enabled", False)),
    }


@router.post("/setup", response_model=AdminSetupOut)
def setup_admin(payload: AdminSetupIn) -> AdminSetupOut:
    """First-time Single-Admin password setup; returns one-time 16-char Offline Recovery Key."""
    cfg = security.load_security_config()
    if cfg.get("admin_password_hash"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admin password is already configured. Use Change Password or Offline Recovery.",
        )
    try:
        result = security.setup_admin_password(
            password=payload.password,
            security_question=payload.security_question,
            security_answer=payload.security_answer,
            enable_lock=payload.enable_lock,
            inactivity_timeout_minutes=payload.inactivity_timeout_minutes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return AdminSetupOut(
        recovery_key=result["recovery_key"],
        token=result["token"],
        status=SecurityStatusOut(**result["status"]),
    )


@router.post("/login", response_model=AdminLoginOut)
def admin_login(payload: AdminLoginIn) -> AdminLoginOut:
    """Unlock the desktop app using the Admin password."""
    if not security.verify_admin_password(payload.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect Admin password.",
        )
    token = security.create_session_token()
    return AdminLoginOut(
        token=token,
        status=SecurityStatusOut(**security.get_public_security_status()),
    )


@router.post("/lock")
def lock_app(authorization: str | None = Header(default=None)) -> dict[str, str]:
    """Immediately lock the app by revoking the active Admin session token."""
    token = _extract_bearer(authorization)
    security.revoke_session_token(token)
    return {"status": "locked"}


@router.post("/change-password", response_model=AdminSetupOut)
def change_password(
    payload: ChangePasswordIn,
    authorization: str | None = Header(default=None),
) -> AdminSetupOut:
    """Change Admin password (requires current password) and rotate the 16-char recovery key."""
    require_admin(authorization)
    if not security.verify_admin_password(payload.current_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current Admin password is incorrect.",
        )
    cfg = security.load_security_config()
    try:
        result = security.setup_admin_password(
            password=payload.new_password,
            security_question=payload.security_question if payload.security_question is not None else cfg.get("security_question"),
            security_answer=payload.security_answer,
            enable_lock=bool(cfg.get("lock_enabled", True)),
            inactivity_timeout_minutes=int(cfg.get("inactivity_timeout_minutes", 15)),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return AdminSetupOut(
        recovery_key=result["recovery_key"],
        token=result["token"],
        status=SecurityStatusOut(**result["status"]),
    )


@router.post("/recover/key", response_model=AdminSetupOut)
def recover_with_key(payload: RecoveryResetIn) -> AdminSetupOut:
    """Offline Admin password reset using the 16-character Recovery Key."""
    try:
        result = security.reset_password_with_recovery_key(
            recovery_key=payload.recovery_key,
            new_password=payload.new_password,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return AdminSetupOut(
        recovery_key=result["recovery_key"],
        token=result["token"],
        status=SecurityStatusOut(**result["status"]),
    )


@router.post("/recover/question", response_model=AdminSetupOut)
def recover_with_security_question(payload: SecurityAnswerResetIn) -> AdminSetupOut:
    """Offline Admin password reset using the configured Security Question answer."""
    try:
        result = security.reset_password_with_security_answer(
            answer=payload.security_answer,
            new_password=payload.new_password,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return AdminSetupOut(
        recovery_key=result["recovery_key"],
        token=result["token"],
        status=SecurityStatusOut(**result["status"]),
    )


@router.put("/preferences", response_model=SecurityStatusOut)
def update_preferences(
    payload: LockPreferencesIn,
    authorization: str | None = Header(default=None),
) -> SecurityStatusOut:
    """Enable/disable startup App Lock and update inactivity auto-lock timeout."""
    require_admin(authorization)
    try:
        status_dict = security.update_lock_preferences(
            lock_enabled=payload.lock_enabled,
            inactivity_timeout_minutes=payload.inactivity_timeout_minutes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return SecurityStatusOut(**status_dict)