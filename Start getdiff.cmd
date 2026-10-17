@echo off
REM Double-click to run getdiff. First run installs dependencies and builds (a few minutes).
setlocal
cd /d "%~dp0"
title getdiff

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.
  start "" https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\vite\package.json" (
  echo First run: installing dependencies and building. This takes a few minutes...
  call npm.cmd run setup -- --no-browsers
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

call npm.cmd start
pause
