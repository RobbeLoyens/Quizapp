@echo off
setlocal
cd /d "%~dp0"
if errorlevel 1 (
  echo Could not open the Familiyquiz folder.
  pause
  exit /b 1
)

node --version >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 18 or newer, then try again.
  pause
  exit /b 1
)

set "PORT=3000"
echo Starting Familiyquiz. Keep this window open while playing.
echo.
node server.js --open
set "exitcode=%errorlevel%"
echo.
if not "%exitcode%"=="0" echo The server could not start. See the message above.
echo The quiz server has stopped.
pause
exit /b %exitcode%
