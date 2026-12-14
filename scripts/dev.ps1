# One-Click Desktop Dev Launcher:
# Starts FastAPI Backend (Port 8000) + Vite Frontend (Port 5173) + Native Electron Desktop Window

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$VenvPython = Join-Path $RepoRoot ".venv\Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Error "Virtual environment not found at $VenvPython. Run 'python -m venv .venv' first."
}

Write-Host "[1/3] Starting FastAPI backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
$BackendProc = Start-Process -FilePath $VenvPython `
    -ArgumentList "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000", "--reload" `
    -WorkingDirectory $RepoRoot `
    -PassThru

Write-Host "[2/3] Starting Vite React server on http://127.0.0.1:5173 ..." -ForegroundColor Cyan
$FrontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run", "dev" `
    -WorkingDirectory (Join-Path $RepoRoot "frontend") `
    -PassThru

try {
    # Wait for Vite dev server
    Start-Sleep -Seconds 3
    Write-Host "[3/3] Launching native AutoCare Pro Electron Desktop Window..." -ForegroundColor Green
    $env:AUTOCARE_DEV_URL = "http://127.0.0.1:5173"
    Push-Location (Join-Path $RepoRoot "desktop")
    & npx electron .
    Pop-Location
}
finally {
    Write-Host "Shutting down dev servers cleanly..." -ForegroundColor Yellow
    if ($FrontendProc -and -not $FrontendProc.HasExited) {
        & taskkill /PID $FrontendProc.Id /T /F 2>$null | Out-Null
    }
    if ($BackendProc -and -not $BackendProc.HasExited) {
        & taskkill /PID $BackendProc.Id /T /F 2>$null | Out-Null
    }
}