@echo off
echo Starting Ambilight Sync Server...
echo.
echo Step 1: Find your IP address below (look for IPv4 Address)
ipconfig | findstr "IPv4"
echo.
echo Step 2: On your phone, open Chrome/Safari and go to:
echo http://YOUR_IP_ADDRESS:5000
echo.
echo.
echo.
for %%I in ("%~dp0..") do set "APP_DIR=%%~fI"
echo Starting FAST Server (DXCam Enabled)...
python "%APP_DIR%\server_fast.py"
pause
pause
