@echo off
echo Requesting Administrator privileges to fix Firewall...

:: Check for permissions
>nul 2>&1 "%SYSTEMROOT%\system32\cacls.exe" "%SYSTEMROOT%\system32\config\system"

:: If error flag set, we do not have admin.
if '%errorlevel%' NEQ '0' (
    echo Requesting administrative privileges...
    goto UACPrompt
) else ( goto gotAdmin )

:UACPrompt
    echo Set UAC = CreateObject^("Shell.Application"^) > "%temp%\getadmin.vbs"
    echo UAC.ShellExecute "%~s0", "", "", "runas", 1 >> "%temp%\getadmin.vbs"
    "%temp%\getadmin.vbs"
    exit /B

:gotAdmin
    if exist "%temp%\getadmin.vbs" ( del "%temp%\getadmin.vbs" )
    pushd "%CD%"
    CD /D "%~dp0"

echo.
echo ==========================================
echo FIXING FIREWALL FOR PORT 5000
echo ==========================================
echo.
netsh advfirewall firewall add rule name="Allow Flask 5000" dir=in action=allow protocol=TCP localport=5000
echo.
echo Firewall rule added successfully!
echo.
echo You should now be able to connect from your phone.
echo Your IP addresses are:
ipconfig | findstr "IPv4"
echo Try refreshing the page on your phone using one of the IPs above on port 5000.
echo.
pause
