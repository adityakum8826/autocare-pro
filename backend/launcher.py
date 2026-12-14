"""PyInstaller frozen entry point so `backend.*` imports always resolve cleanly."""

from __future__ import annotations

import sys
from pathlib import Path

if getattr(sys, "frozen", False):
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass and str(meipass) not in sys.path:
        sys.path.insert(0, str(meipass))
else:
    root = str(Path(__file__).resolve().parent.parent)
    if root not in sys.path:
        sys.path.insert(0, root)

import uvicorn
from backend.core.config import API_HOST, API_PORT
from backend.main import app


def main() -> None:
    uvicorn.run(
        app,
        host=API_HOST,
        port=API_PORT,
        log_level="info",
    )


if __name__ == "__main__":
    main()