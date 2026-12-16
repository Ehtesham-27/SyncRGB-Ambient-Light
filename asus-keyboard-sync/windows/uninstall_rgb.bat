@echo off
setlocal
for %%I in ("%~dp0..") do set "APP_DIR=%%~fI"
for %%I in ("%~dp0..\..") do set "ROOT_DIR=%%~fI"

echo This will remove the global 'rgb' command and delete:
echo   %ROOT_DIR%
echo.
set /p "CONFIRM=Are you sure you want to uninstall SyncRGB? (Y/N): "
if /i not "%CONFIRM%"=="Y" (
    echo Cancelled.
    pause
    exit /b 0
)

rem Remove global rgb.cmd from Python Scripts directory if present
for /f "delims=" %%I in ('python -c "import sysconfig; print(sysconfig.get_path('scripts'))" 2^>nul') do set "SCRIPTS_DIR=%%I"
if not defined SCRIPTS_DIR (
    for /d %%D in ("%LocalAppData%\Programs\Python\Python3*") do (
        if exist "%%D\Scripts\rgb.cmd" del /f /q "%%D\Scripts\rgb.cmd" >nul 2>&1
    )
) else (
    if exist "%SCRIPTS_DIR%\rgb.cmd" (
        del /f /q "%SCRIPTS_DIR%\rgb.cmd" >nul 2>&1
        echo Removed %SCRIPTS_DIR%\rgb.cmd
    )
)

rem Also check if a separate local .venv or __pycache__ exists
if exist "%APP_DIR%\__pycache__" rmdir /s /q "%APP_DIR%\__pycache__" >nul 2>&1
if exist "%APP_DIR%\.venv" rmdir /s /q "%APP_DIR%\.venv" >nul 2>&1

echo.
echo Cleaning up folder and exiting...
cd /d "%TEMP%"
start "" /b cmd /c "timeout /t 2 /nobreak >nul & rmdir /s /q "%ROOT_DIR%""
exit /b 0
