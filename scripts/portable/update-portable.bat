@echo off
setlocal
chcp 65001 >nul
title Euler Forge Portable Updater
set "SCRIPT_DIR=%~dp0"
set "PS_SCRIPT=%SCRIPT_DIR%update-portable.ps1"

if not exist "%PS_SCRIPT%" (
    echo [ERROR] Missing update-portable.ps1 next to update-portable.bat
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%PS_SCRIPT%" %*
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
    echo.
    echo [Euler Forge] Update stopped with exit code %RC%.
    pause
)
exit /b %RC%
