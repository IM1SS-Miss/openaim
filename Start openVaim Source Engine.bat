@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "AIM_NATIVE_EXE=%~dp0native\build\release\apps\client\aimval-engine.exe"
if not defined AIM_NATIVE_ROOT if exist "%~dp0native\assets-local\content\maps\ascent.pack" set "AIM_NATIVE_ROOT=%~dp0native"
if /i "%~1"=="--check" (
    call "%~dp0Start openVaim Native.bat" --check
) else (
    call "%~dp0Start openVaim Native.bat"
)
exit /b %errorlevel%
