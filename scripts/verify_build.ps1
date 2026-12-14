# Clean Build Verification (SRS Section 6):
# Confirms main.exe exists, frontend index.html exists, and ZERO .db/.sqlite files exist in desktop/resources/

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$ResourcesDir = Join-Path $RepoRoot "desktop\resources"
$MainExe = Join-Path $ResourcesDir "backend\main.exe"
$FrontendHtml = Join-Path $ResourcesDir "frontend\index.html"

Write-Host "=== Running Clean Build Verification ===" -ForegroundColor Cyan

if (-not (Test-Path $MainExe)) {
    throw "BUILD VERIFICATION FAILED: Missing bundled backend executable at $MainExe"
}
if (-not (Test-Path $FrontendHtml)) {
    throw "BUILD VERIFICATION FAILED: Missing compiled frontend at $FrontendHtml"
}

$LeakedDbFiles = Get-ChildItem -Path $ResourcesDir -Recurse -File -Include *.db, *.sqlite, *.sqlite3, *.log, app_security.json, app_cloud_update_config.json -ErrorAction SilentlyContinue
if ($LeakedDbFiles) {
    $list = ($LeakedDbFiles | ForEach-Object { $_.FullName }) -join "`n"
    throw "SECURITY / ISOLATION CHECK FAILED! Found private data files in resources/:`n$list"
}

Write-Host "[PASS] main.exe verified: $MainExe" -ForegroundColor Green
Write-Host "[PASS] frontend bundle verified: $FrontendHtml" -ForegroundColor Green
Write-Host "[PASS] Zero .db/.sqlite/secret files in desktop/resources/" -ForegroundColor Green
