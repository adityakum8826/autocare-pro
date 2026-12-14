# ==============================================================================
# Full Windows Installer Build Pipeline (Runs on any Windows 10/11 PC with zero extra software)
# 1. Generate default desktop/assets/icon.ico if missing
# 2. Frontend: npx tsc --noEmit && npm run build
# 3. Backend: python -m compileall && PyInstaller --onedir --name main (with --paths . & --collect-submodules)
# 4. Stage into desktop/resources/ + run verify_build.ps1
# 5. Package Windows NSIS x64 Installer -> desktop/dist/AutoCare Pro Setup 1.0.0.exe
# ==============================================================================

$ErrorActionPreference = "Stop"
$RepoRoot    = Split-Path -Parent $PSScriptRoot
$VenvPython  = Join-Path $RepoRoot ".venv\Scripts\python.exe"
$PyInstaller = Join-Path $RepoRoot ".venv\Scripts\pyinstaller.exe"

if (-not (Test-Path $VenvPython)) {
    throw "Missing Python virtual environment at $VenvPython"
}

$IconPath = Join-Path $RepoRoot "desktop\assets\icon.ico"
if (-not (Test-Path $IconPath)) {
    Write-Host "[0/5] Generating default AutoCare Pro desktop icon..." -ForegroundColor Cyan
    & $VenvPython -c "from PIL import Image, ImageDraw; img=Image.new('RGBA',(256,256),(2,132,199,255)); d=ImageDraw.Draw(img); d.rounded_rectangle([16,16,240,240],radius=48,fill=(2,132,199,255),outline=(255,255,255,255),width=10); d.ellipse([78,78,178,178],outline=(255,255,255,255),width=18); img.save(r'$IconPath', format='ICO', sizes=[(256,256),(128,128),(64,64),(48,48),(32,32),(16,16)])"
}

Write-Host "`n[1/5] Building Frontend (tsc --noEmit & vite build)..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot "frontend")
try {
    & npx tsc --noEmit
    if ($LASTEXITCODE -ne 0) { throw "TypeScript check failed." }
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw "Vite build failed." }
}
finally {
    Pop-Location
}

Write-Host "`n[2/5] Compiling Python Backend & Packaging main.exe..." -ForegroundColor Cyan
& $VenvPython -m compileall -q (Join-Path $RepoRoot "backend")
if ($LASTEXITCODE -ne 0) { throw "Python syntax check failed." }

$DistDir  = Join-Path $RepoRoot "backend\dist"
$BuildDir = Join-Path $RepoRoot "backend\build"
Remove-Item -Recurse -Force $DistDir, $BuildDir -ErrorAction SilentlyContinue

Push-Location $RepoRoot
try {
    & $PyInstaller `
        --noconfirm `
        --clean `
        --onedir `
        --noconsole `
        --name main `
        --paths $RepoRoot `
        --collect-submodules backend `
        --collect-submodules reportlab `
        --distpath $DistDir `
        --workpath $BuildDir `
        --hidden-import uvicorn.logging `
        --hidden-import uvicorn.loops.auto `
        --hidden-import uvicorn.protocols.http.auto `
        --hidden-import uvicorn.protocols.websockets.auto `
        --hidden-import uvicorn.lifespan.on `
        --hidden-import sqlalchemy.sql.default_comparator `
        backend\launcher.py
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller packaging failed." }
}
finally {
    Pop-Location
}

Write-Host "`n[3/5] Staging bundled resources into desktop/resources/..." -ForegroundColor Cyan
$ResourcesDir = Join-Path $RepoRoot "desktop\resources"
Remove-Item -Recurse -Force $ResourcesDir -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path (Join-Path $ResourcesDir "backend") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $ResourcesDir "frontend") | Out-Null

Copy-Item -Recurse -Force (Join-Path $DistDir "main\*") (Join-Path $ResourcesDir "backend")
Copy-Item -Recurse -Force (Join-Path $RepoRoot "frontend\dist\*") (Join-Path $ResourcesDir "frontend")

Write-Host "`n[4/5] Running verify_build.ps1..." -ForegroundColor Cyan
& (Join-Path $RepoRoot "scripts\verify_build.ps1")

Write-Host "`n[5/5] Building Windows NSIS x64 Setup .exe..." -ForegroundColor Cyan
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
Push-Location (Join-Path $RepoRoot "desktop")
try {
    if (-not (Test-Path "node_modules")) {
        & npm install
    }
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw "Electron Builder failed." }
}
finally {
    Pop-Location
}

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "BUILD COMPLETE! Installer generated in: desktop\dist\" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Get-ChildItem (Join-Path $RepoRoot "desktop\dist\*.exe") | ForEach-Object {
    Write-Host " -> $($_.FullName)" -ForegroundColor Yellow
}