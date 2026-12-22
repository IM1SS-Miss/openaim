@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "AIM_TRUE_STRETCH=2090x1440"
echo True stretch 2090x1440 - native practice and coach
if /i "%~1"=="--check" (
    call "%~dp0Start openVaim Source Engine.bat" --check
) else (
    call "%~dp0Start openVaim Source Engine.bat"
)
exit /b %errorlevel%
