@echo off
chcp 65001 >nul
setlocal
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
cd /d "%~dp0"

python "%~dp0scripts\deploy-and-push.py" %*
set EXIT_CODE=%ERRORLEVEL%

echo.
if "%DEPLOY_NO_PAUSE%"=="" pause
exit /b %EXIT_CODE%
