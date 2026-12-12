@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
where java >nul 2>nul
if errorlevel 1 (
  echo Java was not found on this PC.
  echo Install Java 21 first, then run this file again:
  echo   https://adoptium.net/temurin/releases/?version=21
  echo See README.md, step 1.
  echo.
  pause
  exit /b 1
)
java -Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8 KrideTestServer.java mock
if errorlevel 1 if not exist work echo If the lines above are not in Korean, check that "java -version" shows 21 or newer.
echo.
echo The server has stopped. You can close this window.
pause
