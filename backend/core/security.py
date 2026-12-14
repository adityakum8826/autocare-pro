"""Single-Admin PBKDF2-HMAC-SHA256 auth, App Lock, and Offline Recovery Key."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import string
from datetime import datetime, timezone
from typing import Any

from backend.core.config import SECURITY_CONFIG_PATH, ensure_directories

PBKDF2_ITERATIONS = 200_000
SALT_BYTES = 16
VALID_TIMEOUTS = {0, 5, 15, 30, 60}

_ACTIVE_SESSIONS: set[str] = set()

DEFAULT_SECURITY_CONFIG: dict[str, Any] = {
    "lock_enabled": False,
    "inactivity_timeout_minutes": 15,
    "admin_password_hash": None,
    "recovery_key_hash": None,
    "security_question": None,
    "security_answer_hash": None,
    "updated_at": None,
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def hash_secret(secret: str) -> str:
    """Hash a password, recovery key, or security answer using PBKDF2-HMAC-SHA256."""
    salt = secrets.token_bytes(SALT_BYTES)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        secret.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
    )
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_secret(secret: str, stored_hash: str | None) -> bool:
    """Constant-time verification of a secret against a stored PBKDF2 hash."""
    if not secret or not stored_hash:
        return False
    try:
        algorithm, iterations_str, salt_hex, hash_hex = stored_hash.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        iterations = int(iterations_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except (ValueError, TypeError):
        return False

    derived = hashlib.pbkdf2_hmac(
        "sha256",
        secret.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(derived, expected)


def _normalize_recovery_key(key: str) -> str:
    return key.replace("-", "").replace(" ", "").strip().upper()


def generate_recovery_key() -> str:
    """Generate a 16-character offline recovery key formatted as XXXX-XXXX-XXXX-XXXX."""
    alphabet = string.ascii_uppercase + string.digits
    raw = "".join(secrets.choice(alphabet) for _ in range(16))
    return f"{raw[0:4]}-{raw[4:8]}-{raw[8:12]}-{raw[12:16]}"


def load_security_config() -> dict[str, Any]:
    """Load app_security.json from %APPDATA%\\AutoCarePro\\data."""
    ensure_directories()
    if not SECURITY_CONFIG_PATH.exists():
        config = DEFAULT_SECURITY_CONFIG.copy()
        save_security_config(config)
        return config
    try:
        with SECURITY_CONFIG_PATH.open("r", encoding="utf-8") as f:
            data = json.load(f)
        merged = DEFAULT_SECURITY_CONFIG.copy()
        if isinstance(data, dict):
            merged.update(data)
        return merged
    except (json.JSONDecodeError, OSError):
        return DEFAULT_SECURITY_CONFIG.copy()


def save_security_config(config: dict[str, Any]) -> dict[str, Any]:
    """Atomically write app_security.json to %APPDATA%."""
    ensure_directories()
    merged = DEFAULT_SECURITY_CONFIG.copy()
    merged.update(config)
    merged["updated_at"] = _utc_now_iso()
    tmp_path = SECURITY_CONFIG_PATH.with_suffix(".tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(merged, f, indent=2)
    tmp_path.replace(SECURITY_CONFIG_PATH)
    return merged


def setup_admin_password(
    password: str,
    security_question: str | None = None,
    security_answer: str | None = None,
    enable_lock: bool = True,
    inactivity_timeout_minutes: int = 15,
) -> dict[str, Any]:
    """Set or update the single Admin password and generate a fresh 16-char recovery key."""
    if len(password.strip()) < 4:
        raise ValueError("Admin password must be at least 4 characters.")
    if inactivity_timeout_minutes not in VALID_TIMEOUTS:
        raise ValueError(f"Timeout must be one of {sorted(VALID_TIMEOUTS)} minutes.")

    config = load_security_config()
    recovery_key = generate_recovery_key()

    config["admin_password_hash"] = hash_secret(password)
    config["recovery_key_hash"] = hash_secret(_normalize_recovery_key(recovery_key))
    config["lock_enabled"] = enable_lock
    config["inactivity_timeout_minutes"] = inactivity_timeout_minutes

    if security_question and security_answer:
        config["security_question"] = security_question.strip()
        config["security_answer_hash"] = hash_secret(security_answer.strip().lower())
    elif security_question == "":
        config["security_question"] = None
        config["security_answer_hash"] = None

    save_security_config(config)
    invalidate_all_sessions()
    token = create_session_token()

    return {
        "recovery_key": recovery_key,
        "token": token,
        "status": get_public_security_status(),
    }


def verify_admin_password(password: str) -> bool:
    """Verify the Admin password against the stored PBKDF2 hash."""
    config = load_security_config()
    return verify_secret(password, config.get("admin_password_hash"))


def reset_password_with_recovery_key(recovery_key: str, new_password: str) -> dict[str, Any]:
    """Offline Admin password reset using the 16-character recovery key."""
    config = load_security_config()
    normalized = _normalize_recovery_key(recovery_key)
    if not verify_secret(normalized, config.get("recovery_key_hash")):
        raise ValueError("Invalid recovery key.")
    return setup_admin_password(
        password=new_password,
        security_question=config.get("security_question"),
        security_answer=None,
        enable_lock=config.get("lock_enabled", True),
        inactivity_timeout_minutes=config.get("inactivity_timeout_minutes", 15),
    )


def reset_password_with_security_answer(answer: str, new_password: str) -> dict[str, Any]:
    """Offline Admin password reset using the configured security question answer."""
    config = load_security_config()
    if not config.get("security_answer_hash"):
        raise ValueError("Security question is not configured.")
    if not verify_secret(answer.strip().lower(), config.get("security_answer_hash")):
        raise ValueError("Incorrect security answer.")
    return setup_admin_password(
        password=new_password,
        security_question=config.get("security_question"),
        security_answer=answer,
        enable_lock=config.get("lock_enabled", True),
        inactivity_timeout_minutes=config.get("inactivity_timeout_minutes", 15),
    )


def update_lock_preferences(
    lock_enabled: bool,
    inactivity_timeout_minutes: int | None = None,
) -> dict[str, Any]:
    """Toggle App Lock on/off or change inactivity timeout."""
    config = load_security_config()
    if lock_enabled and not config.get("admin_password_hash"):
        raise ValueError("Set an Admin password before enabling App Lock.")
    if inactivity_timeout_minutes is not None:
        if inactivity_timeout_minutes not in VALID_TIMEOUTS:
            raise ValueError(f"Timeout must be one of {sorted(VALID_TIMEOUTS)} minutes.")
        config["inactivity_timeout_minutes"] = inactivity_timeout_minutes
    config["lock_enabled"] = lock_enabled
    save_security_config(config)
    return get_public_security_status()


def create_session_token() -> str:
    """Issue a new in-memory desktop session token for the Admin."""
    token = secrets.token_urlsafe(32)
    _ACTIVE_SESSIONS.add(token)
    return token


def validate_session_token(token: str | None) -> bool:
    """Return True if lock is disabled or the bearer token is active."""
    config = load_security_config()
    if not config.get("lock_enabled", False):
        return True
    if not token:
        return False
    return token in _ACTIVE_SESSIONS


def revoke_session_token(token: str | None) -> None:
    if token:
        _ACTIVE_SESSIONS.discard(token)


def invalidate_all_sessions() -> None:
    _ACTIVE_SESSIONS.clear()


def get_public_security_status() -> dict[str, Any]:
    """Return safe, non-secret security state for the frontend."""
    config = load_security_config()
    return {
        "role": "admin",
        "lock_enabled": bool(config.get("lock_enabled", False)),
        "password_configured": bool(config.get("admin_password_hash")),
        "inactivity_timeout_minutes": int(config.get("inactivity_timeout_minutes", 15)),
        "has_security_question": bool(config.get("security_question") and config.get("security_answer_hash")),
        "security_question": config.get("security_question"),
        "updated_at": config.get("updated_at"),
    }