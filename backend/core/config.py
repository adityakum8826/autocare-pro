"""App version, metadata, and isolated %APPDATA% directory paths."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

APP_NAME = "AutoCarePro"
APP_DISPLAY_NAME = "AutoCare Pro"
APP_VERSION = "1.0.0"

API_HOST = "127.0.0.1"
API_PORT = 8000


def get_app_base_dir() -> Path:
    """Return persistent %APPDATA%\\AutoCarePro directory (survives .exe upgrades)."""
    appdata = os.environ.get("APPDATA")
    if appdata:
        return Path(appdata) / APP_NAME
    return Path.home() / f".{APP_NAME.lower()}"


APP_BASE_DIR = get_app_base_dir()
DATA_DIR = APP_BASE_DIR / "data"
DB_PATH = DATA_DIR / "autocare_pro.db"
SECURITY_CONFIG_PATH = DATA_DIR / "app_security.json"
CLOUD_UPDATE_CONFIG_PATH = DATA_DIR / "app_cloud_update_config.json"
BACKUPS_DIR = DATA_DIR / "backups"
UPLOADS_DIR = DATA_DIR / "uploads"
UPDATES_DIR = DATA_DIR / "updates"
LOG_PATH = APP_BASE_DIR / "backend.log"

DEFAULT_CLOUD_UPDATE_CONFIG: dict[str, Any] = {
    "github_repo": "",
    "last_update_check": None,
    "google_drive_enabled": False,
    "google_drive_folder": "",
    "auto_mirror_backups": False,
    "max_cloud_snapshots": 20,
}

BUILTIN_RELEASES: list[dict[str, Any]] = [
    {
        "version": "1.0.0",
        "date": "2026-12-12",
        "title": "Initial Release — AutoCare Pro",
        "notes": [
            "Offline-first Windows desktop billing, GST compliance, and spare parts inventory.",
            "Workshop Job Cards with vehicle number-plate lookup and 1-click Tax Invoice conversion.",
            "Single-Admin PBKDF2-SHA256 App Lock with 16-character offline recovery key.",
            "Atomic SQLite backups, Google Drive snapshot sync, and GitHub Releases updater.",
        ],
    }
]


def ensure_directories() -> None:
    """Create all isolated runtime directories under %APPDATA% if missing."""
    for directory in (APP_BASE_DIR, DATA_DIR, BACKUPS_DIR, UPLOADS_DIR, UPDATES_DIR):
        directory.mkdir(parents=True, exist_ok=True)


def load_cloud_update_config() -> dict[str, Any]:
    """Load cloud sync and GitHub update preferences from %APPDATA%."""
    ensure_directories()
    if not CLOUD_UPDATE_CONFIG_PATH.exists():
        save_cloud_update_config(DEFAULT_CLOUD_UPDATE_CONFIG.copy())
        return DEFAULT_CLOUD_UPDATE_CONFIG.copy()
    try:
        with CLOUD_UPDATE_CONFIG_PATH.open("r", encoding="utf-8") as f:
            data = json.load(f)
        merged = DEFAULT_CLOUD_UPDATE_CONFIG.copy()
        if isinstance(data, dict):
            merged.update(data)
        return merged
    except (json.JSONDecodeError, OSError):
        return DEFAULT_CLOUD_UPDATE_CONFIG.copy()


def save_cloud_update_config(config: dict[str, Any]) -> dict[str, Any]:
    """Persist cloud sync and GitHub update preferences atomically."""
    ensure_directories()
    merged = DEFAULT_CLOUD_UPDATE_CONFIG.copy()
    merged.update(config)
    tmp_path = CLOUD_UPDATE_CONFIG_PATH.with_suffix(".tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(merged, f, indent=2)
    tmp_path.replace(CLOUD_UPDATE_CONFIG_PATH)
    return merged