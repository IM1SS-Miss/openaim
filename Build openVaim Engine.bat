@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0native" || exit /b 1
for /f "usebackq delims=" %%V in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "AV_VS=%%V"
if not defined AV_VS goto :failed
call "%AV_VS%\VC\Auxiliary\Build\vcvars64.bat" || goto :failed
set "AV_CMAKE=%AV_VS%\Common7\IDE\CommonExtensions\Microsoft\CMake"
set "PATH=%AV_CMAKE%\CMake\bin;%AV_CMAKE%\Ninja;%PATH%"
set "VCPKG_ROOT=%AV_VS%\VC\vcpkg"
set "VCPKG_MAX_CONCURRENCY=6"
if exist "build\cargo\bin\cargo.exe" (
    set "CARGO_HOME=%CD%\build\cargo"
    set "RUSTUP_HOME=%CD%\build\rustup"
    set "PATH=%CD%\build\cargo\bin;%PATH%"
)
set "CARGO_TARGET_DIR=%CD:\=/%/build/cargo-target"
where cargo.exe >nul 2>&1 || goto :failed
cmake.exe --preset release || goto :failed
cmake.exe --build --preset release --target aimval --parallel 6 || goto :failed
echo Built "%CD%\build\release\apps\client\aimval-engine.exe"
popd
exit /b 0

:failed
echo Build failed. Check the Visual Studio C++ tools, CMake, Ninja, vcpkg and Rust MSVC toolchain.
popd
exit /b 1
