"""Free in-app software updates via public GitHub Releases API."""

from __future__ import annotations

import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from backend.core.config import (
    APP_VERSION,
    UPDATES_DIR,
    ensure_directories,
    load_cloud_update_config,
    save_cloud_update_config,
)


def parse_semver(version: str) -> tuple[int, int, int]:
    """Parse 'v1.2.3' or '1.2.3' into a comparable (major, minor, patch) tuple."""
    cleaned = re.sub(r"^v", "", (version or "").strip(), flags=re.IGNORECASE)
    match = re.match(r"^(\d+)(?:\.(\d+))?(?:\.(\d+))?", cleaned)
    if not match:
        return (0, 0, 0)
    return (
        int(match.group(1) or 0),
        int(match.group(2) or 0),
        int(match.group(3) or 0),
    )


def is_newer_version(latest: str, current: str) -> bool:
    return parse_semver(latest) > parse_semver(current)


def check_for_updates(github_repo_override: str | None = None) -> dict[str, Any]:
    """Query public GitHub Releases API and compare latest tag against APP_VERSION."""
    cfg = load_cloud_update_config()
    repo = (github_repo_override if github_repo_override is not None else cfg.get("github_repo", "")).strip()
    checked_at = datetime.now(timezone.utc).isoformat()

    base_result: dict[str, Any] = {
        "current_version": APP_VERSION,
        "latest_version": APP_VERSION,
        "update_available": False,
        "github_repo": repo,
        "release_name": "",
        "published_at": "",
        "release_notes": "",
        "download_url": "",
        "asset_name": "",
        "checked_at": checked_at,
        "error": None,
    }

    if not repo or "/" not in repo:
        base_result["error"] = "GitHub repository is not configured (expected format: owner/repo)."
        return base_result

    api_url = f"https://api.github.com/repos/{repo}/releases"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": f"AutoCarePro/{APP_VERSION}",
    }

    try:
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            resp = client.get(api_url, headers=headers)
            if resp.status_code == 404:
                base_result["error"] = f"Repository '{repo}' not found or has no public releases."
                return base_result
            resp.raise_for_status()
            releases = resp.json()
    except Exception as exc:
        base_result["error"] = f"Unable to reach GitHub Releases: {exc}"
        return base_result

    cfg["last_update_check"] = checked_at
    if github_repo_override:
        cfg["github_repo"] = repo
    save_cloud_update_config(cfg)

    valid_releases = [r for r in releases if not r.get("draft") and not r.get("prerelease")]
    if not valid_releases:
        return base_result

    latest = valid_releases[0]
    latest_tag = str(latest.get("tag_name") or APP_VERSION).lstrip("vV")
    assets = latest.get("assets") or []
    exe_asset = next((a for a in assets if str(a.get("name", "")).lower().endswith(".exe")), None)

    base_result.update(
        {
            "latest_version": latest_tag,
            "update_available": is_newer_version(latest_tag, APP_VERSION),
            "release_name": str(latest.get("name") or f"v{latest_tag}"),
            "published_at": str(latest.get("published_at") or ""),
            "release_notes": str(latest.get("body") or ""),
            "download_url": str(exe_asset.get("browser_download_url", "")) if exe_asset else "",
            "asset_name": str(exe_asset.get("name", "")) if exe_asset else "",
        }
    )
    return base_result


def download_and_launch_installer(download_url: str, asset_name: str, launch: bool = True) -> dict[str, Any]:
    """Download the newer .exe setup asset into %APPDATA%\\AutoCarePro\\data\\updates\\ and optionally run it."""
    ensure_directories()
    if not download_url.startswith("https://"):
        raise ValueError("Installer download URL must use HTTPS.")

    safe_name = Path(asset_name or "AutoCarePro_Update.exe").name
    if not safe_name.lower().endswith(".exe"):
        safe_name += ".exe"

    target = UPDATES_DIR / safe_name
    tmp_target = target.with_suffix(".downloading")

    with httpx.Client(timeout=180.0, follow_redirects=True) as client:
        with client.stream("GET", download_url, headers={"User-Agent": f"AutoCarePro/{APP_VERSION}"}) as resp:
            resp.raise_for_status()
            with tmp_target.open("wb") as f:
                for chunk in resp.iter_bytes(chunk_size=65536):
                    if chunk:
                        f.write(chunk)

    tmp_target.replace(target)

    launched = False
    if launch and os.name == "nt":
        os.startfile(str(target))  # noqa: S606
        launched = True

    return {
        "downloaded_path": str(target),
        "size_bytes": target.stat().st_size,
        "launched": launched,
    }