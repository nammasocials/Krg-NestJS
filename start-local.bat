@echo off
setlocal
rem Our own MongoDB uses 27018 so it never clashes with a MongoDB service from an MSI install (27017).
set "MONGO_PORT=27018"
set "URL=http://localhost:4000"

cd /d "%~dp0"
echo ==== Krg local runner ====

rem ---- 0. Node must be installed ----
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Install Node 24 from https://nodejs.org and run this again.
  pause & exit /b 1
)
for /f "delims=" %%V in ('node -v') do echo Node %%V found.

rem ---- 1. Find MongoDB: already extracted ZIP, then an MSI install ----
set "MONGOD="
call :find "%~dp0mongodb-zip"
if not defined MONGOD call :find "C:\Program Files\MongoDB\Server"
if defined MONGOD goto havemongod

echo.
echo MongoDB was not found yet.
echo Enter the full path of the MongoDB .zip or .msi file you downloaded
echo (or of a folder that contains an extracted mongod.exe).
set "SRC="
set /p "SRC=Path: "
set "SRC=%SRC:"=%"
if not exist "%SRC%" (
  echo Not found: %SRC%
  pause & exit /b 1
)
if exist "%SRC%\" goto fromfolder
if /i "%SRC:~-4%"==".zip" goto fromzip
if /i "%SRC:~-4%"==".msi" goto frommsi
echo That is not a .zip, .msi or folder.
pause & exit /b 1

:fromzip
echo Extracting the ZIP to "%~dp0mongodb-zip" (no admin rights needed) ...
powershell -NoProfile -Command "Expand-Archive -LiteralPath $env:SRC -DestinationPath '%~dp0mongodb-zip' -Force"
if errorlevel 1 (pause & exit /b 1)
call :find "%~dp0mongodb-zip"
goto checkmongod

:frommsi
echo Installing MongoDB from the MSI. Windows will ask for administrator permission - click Yes.
echo Only the server is installed, without a Windows service.
powershell -NoProfile -Command "$p = Start-Process msiexec.exe -ArgumentList '/i',('\"' + $env:SRC + '\"'),'/passive','ADDLOCAL=ServerNoService' -Verb RunAs -Wait -PassThru; exit $p.ExitCode"
call :find "C:\Program Files\MongoDB\Server"
goto checkmongod

:fromfolder
call :find "%SRC%"

:checkmongod
if not defined MONGOD (
  echo mongod.exe still was not found. If the MSI install was cancelled, run this again and give the ZIP instead.
  pause & exit /b 1
)

:havemongod
echo Using %MONGOD%

rem ---- 2. Start MongoDB as a one-node replica set ----
echo.
echo [1/5] Starting MongoDB on port %MONGO_PORT% ...
if not exist ".mongo-data" mkdir ".mongo-data"
start "MongoDB" /min "%MONGOD%" --dbpath "%~dp0.mongo-data" --replSet rs0 --bind_ip 127.0.0.1 --port %MONGO_PORT%
call :waitport %MONGO_PORT%
if errorlevel 1 (echo MongoDB did not start. & pause & exit /b 1)
echo [2/5] Setting up the replica set ...
call :needinstall
pushd api
node init-replset.cjs
if errorlevel 1 (echo Replica set setup failed. & popd & pause & exit /b 1)
popd

rem ---- 3. License (asked on every run) ----
echo [3/5] Building the API ...
call corepack pnpm --filter api build
if errorlevel 1 (pause & exit /b 1)

set "LICENSE_FILE=%~dp0license.lic"
set "SEED_ADMIN_USERNAME=admin"
set "SEED_ADMIN_FULL_NAME=Administrator"
echo.
echo ---- License ----
echo The license file (license.lic) holds the created and expiry dates, nothing else.
echo It is opened with a passphrase that only you know; it is kept in memory for this run only.
set "LICENSE_PASSPHRASE="
set /p "LICENSE_PASSPHRASE=License passphrase (shown as you type, at least 8 characters): "
if not defined LICENSE_PASSPHRASE (echo A passphrase is needed. & pause & exit /b 1)
if exist "%LICENSE_FILE%" goto havelicense

echo.
echo No license file yet - let us create one.
:askexpiry
set "LICENSE_EXPIRES="
set /p "LICENSE_EXPIRES=License expiry date (YYYY-MM-DD): "
powershell -NoProfile -Command "if ($env:LICENSE_EXPIRES -match '^\d{4}-\d{2}-\d{2}$' -and [datetime]::TryParse($env:LICENSE_EXPIRES,[ref][datetime]::MinValue)) {exit 0} else {exit 1}"
if errorlevel 1 (echo Not a valid date. & goto askexpiry)
pushd api
node dist/license-cli.js create
set "RC=%errorlevel%"
popd
if not "%RC%"=="0" (pause & exit /b 1)
goto licensed

:havelicense
pushd api
node dist/license-cli.js show
set "RC=%errorlevel%"
popd
if "%RC%"=="3" goto expiredlicense
if not "%RC%"=="0" (echo Could not open the license: wrong passphrase, or the file is damaged. & pause & exit /b 1)
goto licensemenu

:expiredlicense
echo.
echo This license has EXPIRED: the system would be read-only. Enter a new expiry date to renew it.
echo (Press Enter with nothing typed to continue read-only.)
:askrenew
set "LICENSE_EXPIRES="
set /p "LICENSE_EXPIRES=New expiry date (YYYY-MM-DD): "
if not defined LICENSE_EXPIRES goto licensemenu
powershell -NoProfile -Command "if ($env:LICENSE_EXPIRES -match '^\d{4}-\d{2}-\d{2}$' -and [datetime]::TryParse($env:LICENSE_EXPIRES,[ref][datetime]::MinValue)) {exit 0} else {exit 1}"
if errorlevel 1 (echo Not a valid date. & goto askrenew)
pushd api
node dist/license-cli.js renew
set "RC=%errorlevel%"
popd
if not "%RC%"=="0" goto askrenew

:licensemenu
echo.
echo License options:
echo   1 = Keep the license as it is
echo   2 = Change the expiry date
set "A="
set /p "A=Enter 1 or 2: "
if not "%A%"=="2" goto licensed
:askexpirychange
set "LICENSE_EXPIRES="
set /p "LICENSE_EXPIRES=New expiry date (YYYY-MM-DD): "
powershell -NoProfile -Command "if ($env:LICENSE_EXPIRES -match '^\d{4}-\d{2}-\d{2}$' -and [datetime]::TryParse($env:LICENSE_EXPIRES,[ref][datetime]::MinValue)) {exit 0} else {exit 1}"
if errorlevel 1 (echo Not a valid date. & goto askexpirychange)
pushd api
node dist/license-cli.js renew
set "RC=%errorlevel%"
popd
if not "%RC%"=="0" goto askexpirychange
goto licensemenu

:licensed
set "LICENSE_EXPIRES="

set "DB_MODE=real"
set "MONGODB_URI=mongodb://127.0.0.1:%MONGO_PORT%/krg?replicaSet=rs0"
set "CORS_ORIGIN=%URL%"
if not defined JWT_ACCESS_SECRET set "JWT_ACCESS_SECRET=local-test-secret-change-me-0123456789abcdef"

echo Running migrations and creating the super admin if needed ...
call corepack pnpm --filter api db:migrate
if errorlevel 1 (pause & exit /b 1)
call corepack pnpm --filter api db:seed
if errorlevel 1 (pause & exit /b 1)

echo.
set "RESETALL="
set /p "RESETALL=Reset ALL super admin passwords to admin? (y/N): "
if /i not "%RESETALL%"=="y" goto skipresetall
set "RESET_ALL_SUPER_ADMINS=1"
pushd api
node reset-admin.cjs
popd
set "RESET_ALL_SUPER_ADMINS="
:skipresetall
echo.
echo Forgot a password? Type that user name to reset it to "admin" (they must choose a new one at next sign-in).
echo Press Enter to skip.
set "RESET_USER="
set /p "RESET_USER=User name to reset: "
if not defined RESET_USER goto skipreset
pushd api
node reset-admin.cjs
popd
:skipreset

echo [4/5] Starting the API (5000) and the web app (4000) ...
start "Krg API" cmd /k corepack pnpm --filter api dev
start "Krg Web" cmd /k corepack pnpm --filter web dev
echo      Waiting for the API (the first compile takes a minute) ...
call :waitport 5000
if errorlevel 1 (echo The API did not start. Read the error in the Krg API window. & pause & exit /b 1)
call :waitport 4000
if errorlevel 1 (echo The web app did not start. Look at the Krg Web window. & pause & exit /b 1)

echo [5/5] Ready.
start "" "%URL%"
echo.
echo ==================================================
echo   Open:      %URL%
echo   First sign-in:  user name  admin   password  admin
echo   You are asked to choose a new password straight away (the same for every new user).
echo   Other people are added in Settings, Users; each can change their own user name and password.
echo ==================================================
echo Close the MongoDB, Krg API and Krg Web windows to stop everything.
endlocal
exit /b 0

rem ---- helpers ----
:find
rem Sets MONGOD to the newest mongod.exe found under the folder in %1 (unchanged if none).
if not exist "%~1" exit /b 0
for /f "delims=" %%F in ('powershell -NoProfile -Command "Get-ChildItem -LiteralPath '%~1' -Filter mongod.exe -Recurse -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName"') do set "MONGOD=%%F"
exit /b 0

:needinstall
rem Install packages once (the helper scripts need the mongodb driver).
if exist "api\node_modules\mongodb" exit /b 0
echo      Installing packages (first run takes a few minutes) ...
call corepack pnpm install
exit /b 0

:waitport
for /l %%i in (1,1,120) do (
  powershell -NoProfile -Command "if ((New-Object Net.Sockets.TcpClient).ConnectAsync('127.0.0.1',%1).Wait(500)) {exit 0} else {exit 1}" >nul 2>&1 && exit /b 0
  timeout /t 1 >nul
)
exit /b 1
