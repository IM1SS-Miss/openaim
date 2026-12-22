@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem Run the source lobby with an installed Windows engine and its matching packs.
if not defined AIM_NATIVE_ROOT set "AIM_NATIVE_ROOT=D:\openvaim\resources\native"
if not defined AIM_NATIVE_EXE set "AIM_NATIVE_EXE=%AIM_NATIVE_ROOT%\aimval-engine.exe"
if not exist "%AIM_NATIVE_EXE%" goto :missing
if not exist "%AIM_NATIVE_ROOT%\assets-local\content\maps\ascent.pack" goto :missing
if not exist "%AIM_NATIVE_ROOT%\assets-local\content\viewmodels\default-vandal.pack" goto :missing
if /i "%~1"=="--check" (
    call "%~dp0Start openVaim.bat" --check
) else (
    call "%~dp0Start openVaim.bat"
)
exit /b %errorlevel%

:missing
echo Native engine or packs missing. Set AIM_NATIVE_ROOT to the installed resources\native folder.
echo Engine "%AIM_NATIVE_EXE%"
echo Root "%AIM_NATIVE_ROOT%"
if /i not "%~1"=="--check" pause
exit /b 1
