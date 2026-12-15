@echo off
REM HardTalk Christmas Wheel - offline launcher.
REM Builds once if needed, serves the static site locally and opens the browser.
cd /d "%~dp0"
if not exist "out\index.html" (
  echo Building the wheel for the first time...
  call npm run build || (echo Build failed & pause & exit /b 1)
)
start "" http://localhost:3000
call npx serve out -l 3000
