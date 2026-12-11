@echo off
setlocal
cd /d "%~dp0"
title NS Invoice Manager - installer
echo ==== NS Invoice Manager - installer ====
echo.
if not exist "%~dp0app.zip" (echo app.zip is missing next to this file. & pause & exit /b 1)

set "DEST=C:\NSInvoiceManager"
echo The site files are installed into a folder of your choice, on any drive
echo (for example D:\NSInvoiceManager). The folder must be one you can write to.
set /p "DEST=Install folder [%DEST%]: "
set "DEST=%DEST:"=%"
if "%DEST:~-1%"=="\" set "DEST=%DEST:~0,-1%"

if exist "%DEST%\app" (
  echo.
  echo "%DEST%" already has an installation. Updating replaces the program files only;
  echo your data folder - database, license, settings, uploads - is kept.
  set "OK="
  set /p "OK=Update it? (y/N): "
  if /i not "%OK%"=="y" (echo Cancelled. & pause & exit /b 1)
  rmdir /s /q "%DEST%\app"
)
mkdir "%DEST%" 2>nul
if not exist "%DEST%\" (echo Could not create "%DEST%". Choose another folder. & pause & exit /b 1)

echo.
echo Unpacking the site files (this takes a minute) ...
where tar >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Expand-Archive -LiteralPath '%~dp0app.zip' -DestinationPath $env:DEST -Force"
) else (
  tar -xf "%~dp0app.zip" -C "%DEST%"
)
if errorlevel 1 (echo Unpacking failed. & pause & exit /b 1)
copy /y "%~dp0NSInvoiceManager.exe" "%DEST%\" >nul
copy /y "%~dp0NSInvoiceManager.exe.config" "%DEST%\" >nul
if exist "%~dp0README-deployment.md" copy /y "%~dp0README-deployment.md" "%DEST%\" >nul

echo Creating a desktop shortcut ...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'NS Invoice Manager.lnk')); $s.TargetPath=[IO.Path]::Combine($env:DEST,'NSInvoiceManager.exe'); $s.WorkingDirectory=$env:DEST; $s.Save()"

echo.
where node >nul 2>&1
if errorlevel 1 (echo NOTE: Node.js 24 or newer is not installed yet. The manager shows the download link.) else (for /f "delims=" %%V in ('node -v') do echo Node.js %%V found.)
echo MongoDB: the manager asks for a mongod.exe, an extracted ZIP folder or a connection string (local or Atlas).
echo.
echo Installed in %DEST%
start "" "%DEST%\NSInvoiceManager.exe"
endlocal
exit /b 0
