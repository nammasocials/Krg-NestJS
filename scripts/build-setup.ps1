# Builds the single installer file:  release\NSInvoice-Setup.exe
# The exe is a setup wizard with the manager and the built web apps inside it. It asks for an install folder on any
# drive, whether to extract a MongoDB ZIP or use a connection string, then installs app\ (hidden, locked) and data\.
#   powershell -ExecutionPolicy Bypass -File scripts\build-setup.ps1            # builds the apps first
#   powershell -ExecutionPolicy Bypass -File scripts\build-setup.ps1 -SkipApp   # reuse manager\app
# Needs on THIS machine: Node 24, corepack and the .NET SDK.
param([switch]$SkipApp)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$out = Join-Path $root "release"
$publish = Join-Path $out "publish"
$payload = Join-Path $out "payload.zip"

if (-not $SkipApp) { & "$PSScriptRoot\prepare-app.ps1" }
if (-not (Test-Path "manager\app\api\dist\main.js")) { throw "manager\app is empty: run scripts\prepare-app.ps1 first." }

if (Test-Path $out) { Get-ChildItem $out -Force | Remove-Item -Recurse -Force } else { New-Item -ItemType Directory $out | Out-Null }

Write-Host "==> Publish NSInvoiceManager.exe with the apps"
dotnet publish manager -c Release -o $publish --artifacts-path "$out\artifacts\manager" --nologo -v q
if ($LASTEXITCODE -ne 0) { throw "publish of the manager failed" }
Copy-Item "docs\07-deployment.md" "$publish\README-deployment.md"

Write-Host "==> Pack the payload"
& "$env:WINDIR\System32\tar.exe" -a -c -f $payload -C $publish .
if ($LASTEXITCODE -ne 0) { throw "packing the payload failed" }

Write-Host "==> Build the setup wizard"
dotnet publish setup -c Release -o "$out\setup" --artifacts-path "$out\artifacts\setup" "-p:PayloadZip=$payload" --nologo -v q
if ($LASTEXITCODE -ne 0) { throw "setup build failed" }
Copy-Item "$out\setup\NSInvoice-Setup.exe" $out
Remove-Item $publish, "$out\setup", "$out\artifacts", $payload -Recurse -Force
Get-ChildItem $out -Filter *.exe | ForEach-Object { Write-Host ("Done: {0} ({1:N0} MB)" -f $_.FullName, ($_.Length / 1MB)) }
