# Builds the folder you copy to the PC that will run the site:  release\
#   NSInvoiceManager.exe  +  app\api (production build)  +  app\web (Next.js standalone build)
# Needs Node 24 and corepack on THIS machine. The target PC needs only Node 24 and MongoDB installed.
#   powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$out = Join-Path $root "release"
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "csc.exe not found at $csc" }

function Run($what, [scriptblock]$cmd) {
  Write-Host "==> $what"
  & $cmd
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" }
}

if (Test-Path $out) {
  # Keep the data folder (database, license, settings) of an earlier release in the same place.
  Get-ChildItem $out -Force | Where-Object { $_.Name -ne "data" } | Remove-Item -Recurse -Force
}
New-Item -ItemType Directory -Force "$out\app" | Out-Null

Run "Install packages" { corepack pnpm install --frozen-lockfile }
Run "Build the API" { corepack pnpm --filter api build }
Run "Collect the API with its production packages" { corepack pnpm --filter api deploy --prod --legacy "$out\app\api" }
Copy-Item "api\dist" "$out\app\api\dist" -Recurse
Copy-Item "api\migrations" "$out\app\api\migrations" -Recurse
Copy-Item "api\migrate-mongo-config.mjs", "api\init-replset.cjs", "api\reset-admin.cjs" "$out\app\api"

# The /api/* rewrite is fixed when the web app is built: the API always listens on port 5000 here.
$env:API_BASE_URL = "http://localhost:5000"
$env:NEXT_TELEMETRY_DISABLED = "1"
Run "Build the web app" { corepack pnpm --filter web build }
Write-Host "==> Collect the web app"
# xcopy (not Copy-Item) so the pnpm junctions inside the standalone folder become real folders on the target PC.
cmd /c "xcopy `"web\.next\standalone`" `"$out\app\web`" /E /I /H /Q /Y" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Copying the web app failed" }
& "$PSScriptRoot\flatten-pnpm.ps1" -Root "$out\app\web"
New-Item -ItemType Directory -Force "$out\app\web\web\.next" | Out-Null
Copy-Item "web\.next\static" "$out\app\web\web\.next\static" -Recurse
Copy-Item "web\public" "$out\app\web\web\public" -Recurse

Run "Compile NSInvoiceManager.exe" {
  & $csc /nologo /target:winexe "/out:$out\NSInvoiceManager.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll manager\NSInvoiceManager.cs
}
Copy-Item "docs\07-deployment.md" "$out\README-deployment.md"
Write-Host ""
Write-Host "Done: $out"
Write-Host "Copy that folder to the PC (for example C:\NSInvoiceManager), install Node 24 and MongoDB there, and run NSInvoiceManager.exe."
