# Builds the installer package you hand to the people who run the site:
#   release\NSInvoiceManager-Setup\   Install.bat + NSInvoiceManager.exe + app.zip (API and web app, already built)
#   release\NSInvoiceManager-Setup.zip   the same folder as one file
# Install.bat asks for an install folder on any drive, unpacks app.zip there and starts the manager.
# Needs on THIS machine: Node 24, corepack and the .NET SDK. The target PC needs only Node 24 and MongoDB.
#   powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$out = Join-Path $root "release"
$stage = Join-Path $out "stage"
$pkg = Join-Path $out "NSInvoiceManager-Setup"

function Run($what, [scriptblock]$cmd) {
  Write-Host "==> $what"
  & $cmd
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force "$stage\app", $pkg | Out-Null

Run "Install packages" { corepack pnpm install --frozen-lockfile }
Run "Build the API" { corepack pnpm --filter api build }
Run "Collect the API with its production packages" { corepack pnpm --filter api deploy --prod --legacy "$stage\api-raw" }
# Real folders instead of pnpm links, then one flat node_modules (see flatten-pnpm.ps1): far fewer files to unpack.
cmd /c "xcopy `"$stage\api-raw`" `"$stage\app\api`" /E /I /H /Q /Y" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Copying the API failed" }
& "$PSScriptRoot\flatten-pnpm.ps1" -Root "$stage\app\api"
Remove-Item "$stage\api-raw" -Recurse -Force
Copy-Item "api\dist" "$stage\app\api\dist" -Recurse
Copy-Item "api\migrations" "$stage\app\api\migrations" -Recurse
Copy-Item "api\migrate-mongo-config.mjs", "api\init-replset.cjs", "api\reset-admin.cjs", "api\check-mongo.cjs" "$stage\app\api"

# The /api/* rewrite is fixed when the web app is built: the API always listens on port 5000 here.
$env:API_BASE_URL = "http://localhost:5000"
$env:NEXT_TELEMETRY_DISABLED = "1"
Run "Build the web app" { corepack pnpm --filter web build }
Write-Host "==> Collect the web app"
# xcopy (not Copy-Item) so the pnpm junctions inside the standalone folder become real folders on the target PC.
cmd /c "xcopy `"web\.next\standalone`" `"$stage\app\web`" /E /I /H /Q /Y" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Copying the web app failed" }
& "$PSScriptRoot\flatten-pnpm.ps1" -Root "$stage\app\web"
New-Item -ItemType Directory -Force "$stage\app\web\web\.next" | Out-Null
Copy-Item "web\.next\static" "$stage\app\web\web\.next\static" -Recurse
Copy-Item "web\public" "$stage\app\web\web\public" -Recurse

Run "Zip the apps (app.zip)" { tar -a -c -f "$pkg\app.zip" -C $stage app }
Run "Publish NSInvoiceManager.exe" { dotnet publish manager -c Release -o "$out\exe" --nologo -v q }
Copy-Item "$out\exe\NSInvoiceManager.exe", "$out\exe\NSInvoiceManager.exe.config" $pkg
Copy-Item "installer\Install.bat" $pkg
Copy-Item "docs\07-deployment.md" "$pkg\README-deployment.md"
Remove-Item $stage, "$out\exe" -Recurse -Force

Run "Zip the installer folder" { tar -a -c -f "$out\NSInvoiceManager-Setup.zip" -C $out NSInvoiceManager-Setup }
Write-Host ""
Write-Host "Done: $pkg  (and $out\NSInvoiceManager-Setup.zip)"
Write-Host "Give that to the user: unzip, run Install.bat, choose a folder on any drive."
