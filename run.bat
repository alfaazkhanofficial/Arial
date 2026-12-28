@echo off
setlocal
cd /d "%~dp0"

if not exist "node_modules\.bin\electron.cmd" (
    echo [ARIAL] Electron not found in node_modules. Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo [ARIAL] Failed to install dependencies.
        pause
        exit /b 1
    )
)

echo [ARIAL] Starting standalone ARIAL...
call "node_modules\.bin\electron.cmd" . --enable-logging %*
