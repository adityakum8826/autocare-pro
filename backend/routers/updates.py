"""Endpoints: free in-app software updates via public GitHub Releases API."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field

from backend.core.config import (
    APP_DISPLAY_NAME,
    APP_NAME,
    APP_VERSION,
    BUILTIN_RELEASES,
    load_cloud_update_config,
)
from backend.schemas.report import UpdateCheckOut
from backend.services import updater_service

router = APIRouter(prefix="/updates", tags=["Software Updates"])


class DownloadUpdateIn(BaseModel):
    download_url: str = Field(..., min_length=10)
    asset_name: str = Field(default="AutoCarePro_Update.exe", min_length=1)
    launch: bool = True


@router.get("/info")
def get_installed_update_info() -> dict:
    """Return installed version, last checked timestamp, configured repo, and What's New timeline."""
    cfg = load_cloud_update_config()
    return {
        "app_name": APP_NAME,
        "display_name": APP_DISPLAY_NAME,
        "version": APP_VERSION,
        "github_repo": cfg.get("github_repo", ""),
        "last_update_check": cfg.get("last_update_check"),
        "releases": BUILTIN_RELEASES,
    }


@router.get("/check", response_model=UpdateCheckOut)
def check_github_updates(
    repo: str | None = Query(default=None, description="Optional override in owner/repo format"),
) -> UpdateCheckOut:
    """Query public GitHub Releases API and compare semantic versions against installed APP_VERSION."""
    result = updater_service.check_for_updates(github_repo_override=repo)
    return UpdateCheckOut(**result)


@router.post("/download")
def download_and_install_update(payload: DownloadUpdateIn) -> dict:
    """Download the newer .exe installer into %APPDATA%\\AutoCarePro\\data\\updates\\ and launch wizard."""
    try:
        return updater_service.download_and_launch_installer(
            download_url=payload.download_url,
            asset_name=payload.asset_name,
            launch=payload.launch,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Update download failed: {exc}",
        ) from exc