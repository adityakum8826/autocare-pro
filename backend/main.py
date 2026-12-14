"""FastAPI entry point, Uvicorn server, logging, CORS, and Single-Admin router mounts."""

from __future__ import annotations

import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

if getattr(sys, "frozen", False):
    _meipass = getattr(sys, "_MEIPASS", None)
    if _meipass and str(_meipass) not in sys.path:
        sys.path.insert(0, str(_meipass))
else:
    _project_root = str(Path(__file__).resolve().parent.parent)
    if _project_root not in sys.path:
        sys.path.insert(0, _project_root)

from backend.core.config import (
    API_HOST,
    API_PORT,
    APP_DISPLAY_NAME,
    APP_VERSION,
    LOG_PATH,
    ensure_directories,
)
from backend.core.database import init_db
from backend.routers import (
    auth,
    backup_sync,
    catalog,
    customers,
    dashboard,
    gst_reports,
    invoices,
    job_cards,
    purchases,
    settings,
    updates,
    vehicles,
)


def _configure_logging() -> None:
    """Write diagnostic logs to %APPDATA%\\AutoCarePro\\backend.log and console."""
    ensure_directories()
    root_logger = logging.getLogger()
    if root_logger.handlers:
        return
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        handlers=[
            logging.FileHandler(LOG_PATH, encoding="utf-8"),
            logging.StreamHandler(sys.stdout),
        ],
    )


_configure_logging()
logger = logging.getLogger("autocare_pro")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_directories()
    init_db()
    logger.info("%s backend v%s started on http://%s:%s", APP_DISPLAY_NAME, APP_VERSION, API_HOST, API_PORT)
    yield
    logger.info("%s backend shutting down cleanly.", APP_DISPLAY_NAME)


app = FastAPI(
    title=f"{APP_DISPLAY_NAME} API",
    version=APP_VERSION,
    description="Offline-first Automobile & Bike Repair Shop Billing, GST & Inventory API (Single Admin).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "null",
    ],
    allow_origin_regex=r"^(file://.*|app://.*|http://(localhost|127\.0\.0\.1)(:\d+)?)$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["Health"])
def health_check() -> dict[str, str]:
    """Port 8000 health check used by Electron startup and Admin Console diagnostics."""
    return {
        "status": "ok",
        "app": APP_DISPLAY_NAME,
        "version": APP_VERSION,
    }


app.include_router(auth.router)

admin_deps = [Depends(auth.require_admin)]
app.include_router(dashboard.router, dependencies=admin_deps)
app.include_router(customers.router, dependencies=admin_deps)
app.include_router(vehicles.router, dependencies=admin_deps)
app.include_router(catalog.router, dependencies=admin_deps)
app.include_router(job_cards.router, dependencies=admin_deps)
app.include_router(invoices.router, dependencies=admin_deps)
app.include_router(purchases.router, dependencies=admin_deps)
app.include_router(gst_reports.router, dependencies=admin_deps)
app.include_router(backup_sync.router, dependencies=admin_deps)
app.include_router(updates.router, dependencies=admin_deps)
app.include_router(settings.router, dependencies=admin_deps)


if __name__ == "__main__":
    uvicorn.run(
        app,
        host=API_HOST,
        port=API_PORT,
        log_level="info",
    )