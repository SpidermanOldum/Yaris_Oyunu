@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >/dev/null 2>nul
if errorlevel 1 goto nonode
node sunucu.js
exit /b
:nonode
echo.
echo Bu oyunu yerel olarak acmak icin Node.js gerekli: https://nodejs.org
echo Kurmak istemiyorsan oyunu GitHub Pages adresinden ac (orada da calisir).
echo.
pause
