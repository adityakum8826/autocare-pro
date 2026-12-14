@echo off
title AutoCare Pro — Master Admin Console Launcher
:: Request UAC Administrator elevation and launch the 5-Tab WinForms Console
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0AdminConsole.ps1"