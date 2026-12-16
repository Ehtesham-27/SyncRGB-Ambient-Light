@echo off
setlocal EnableDelayedExpansion
set "APP_DIR="
for %%I in ("%~dp0..") do set "APP_DIR=%%~fI"

call :find_python
if not defined PY_EXE (
    echo Python not found. Installing Python automatically...
    where winget >nul 2>&1
    if not errorlevel 1 (
        winget install -e --id Python.Python.3.12 --scope user --silent --accept-package-agreements --accept-source-agreements
    )
    call :find_python
)

if not defined PY_EXE (
    echo Downloading official Python 3.12 installer...
    set "PY_INST=%TEMP%\python-3.12.8-amd64.exe"
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.12.8/python-3.12.8-amd64.exe' -OutFile '%PY_INST%'"
    if exist "%PY_INST%" (
        echo Installing Python 3.12...
        "%PY_INST%" /quiet InstallAllUsers=0 PrependPath=1 Include_test=0
        del "%PY_INST%" >nul 2>&1
    )
    call :find_python
)

if not defined PY_EXE (
    echo.
    echo Error: Could not install Python automatically.
    echo Please install Python from https://www.python.org/downloads/ and check "Add Python to PATH".
    pause
    exit /b 1
)

set "REQ_FILE=%APP_DIR%\requirements.txt"
if not exist "%REQ_FILE%" set "REQ_FILE=%APP_DIR%\..\requirements.txt"
echo Using Python: %PY_EXE%
echo Installing required packages...
"%PY_EXE%" -m pip install -r "%REQ_FILE%"
if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
)

"%PY_EXE%" -c "import sysconfig; print(sysconfig.get_path('scripts'))" > "%TEMP%\syncrgb_scripts.txt"
set /p SCRIPTS_DIR=<"%TEMP%\syncrgb_scripts.txt"
del "%TEMP%\syncrgb_scripts.txt" >nul 2>&1
if not exist "%SCRIPTS_DIR%" mkdir "%SCRIPTS_DIR%"
set "CMD_PATH=%SCRIPTS_DIR%\rgb.cmd"

(
    echo @echo off
    echo "%PY_EXE%" "%APP_DIR%\keyboard_sync.py" --fps 40 --smoothing 0.15 --threshold 1 %%*
) > "%CMD_PATH%"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$d = '%SCRIPTS_DIR%'; $p = [Environment]::GetEnvironmentVariable('Path', 'User'); if (-not $p) { $p = '' }; $parts = $p -split ';' | Where-Object { $_ -ne '' }; if ($parts -notcontains $d) { [Environment]::SetEnvironmentVariable('Path', (($parts + $d) -join ';'), 'User') }"

echo.
echo Setup complete!
echo Open a NEW Command Prompt anywhere and type: rgb
echo (Or double-click start_keyboard_sync.bat)
echo.
echo IMPORTANT if keys don't change color:
echo   1. Settings ^> Personalization ^> Dynamic Lighting ^> OFF
echo   2. Armoury Crate ^> Keyboard Lighting ^> Static (Aura Sync OFF)
echo   3. Press Fn + Up to turn brightness up
pause
exit /b 0

:find_python
set "PY_EXE="
for /f "delims=" %%I in ('python -c "import sys; print(sys.executable)" 2^>nul') do set "PY_EXE=%%I"
if defined PY_EXE exit /b 0
for /f "delims=" %%I in ('py -3 -c "import sys; print(sys.executable)" 2^>nul') do set "PY_EXE=%%I"
if defined PY_EXE exit /b 0
for /d %%D in ("%LocalAppData%\Programs\Python\Python3*") do (
    if exist "%%D\python.exe" (
        set "PY_EXE=%%D\python.exe"
        exit /b 0
    )
)
exit /b 0
