@echo off
cd /d "%~dp0"
set NODE_EXE=node
where node >nul 2>nul
if errorlevel 1 (
  if exist "%ProgramFiles%\nodejs\node.exe" (
    set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
  ) else (
    echo Node.js was not found. Install the LTS version from https://nodejs.org and try again.
    echo If you just installed it, restart the PC once.
    pause
    exit /b 1
  )
)
echo Folder: %CD%
"%NODE_EXE%" editor\server.js
pause
