@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "AIM_COMPARE_RESOLUTION=2090x1440"
echo Native practice only - 2090x1440 Fill + Stretch. Coach uses saved settings.
if /i "%~1"=="--check" (
    call "%~dp0Start openVaim Source Engine.bat" --check
) else (
    call "%~dp0Start openVaim Source Engine.bat"
)
exit /b %errorlevel%
