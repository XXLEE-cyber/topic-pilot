@echo off
setlocal
title topic-pilot MVP
pushd "%~dp0"

if not exist "index.html" (
  echo.
  echo   index.html not found in:
  echo   %CD%
  echo   This script must sit next to index.html.
  echo.
  pause
  exit /b 1
)

set "PORT="
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "$p=8080; while($p -lt 8100){ $c=New-Object Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1',$p); $c.Close(); $p++ } catch { break } }; $p"`) do set "PORT=%%p"
if not defined PORT set "PORT=8080"
set "PORT=%PORT: =%"
set "URL=http://127.0.0.1:%PORT%/"

where python >nul 2>nul
if not errorlevel 1 (
  set "RUNNER=python -m http.server %PORT% --bind 127.0.0.1"
  goto :go
)

where py >nul 2>nul
if not errorlevel 1 (
  set "RUNNER=py -m http.server %PORT% --bind 127.0.0.1"
  goto :go
)

where node >nul 2>nul
if not errorlevel 1 (
  set "RUNNER=npx --yes http-server . -p %PORT% -a 127.0.0.1 -c-1"
  goto :go
)

echo.
echo   Python not found, and Node not found either.
echo   Install Python 3: https://www.python.org/downloads/
echo   Tick "Add python.exe to PATH" during setup.
echo.
pause
exit /b 1

:go
echo.
echo   topic-pilot MVP
echo   Folder : %CD%
echo   URL    : %URL%
echo.
echo   The browser opens in 2 seconds.
echo   Close this window to stop the server, or press Ctrl+C.
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process '%URL%'"

%RUNNER%

echo.
echo   Server stopped.
pause
