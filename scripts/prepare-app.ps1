# Builds the API and the web app and puts the built files into the manager project:
#   manager\app\api   (production build + production packages + helper scripts)
#   manager\app\web   (Next.js standalone build, flattened)
# `dotnet build` / `dotnet publish` of manager\ then carries manager\app next to NSInvoiceManager.exe.
# Needs Node 24 and corepack on THIS machine.
#   powershell -ExecutionPolicy Bypass -File scripts\prepare-app.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$app = Join-Path $root "manager\app"

function Run($what, [scriptblock]$cmd) {
  Write-Host "==> $what"
  & $cmd
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" }
}

if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force $app | Out-Null

Run "Install packages" { corepack pnpm install --frozen-lockfile }
Run "Build the API" { corepack pnpm --filter api build }
# node-linker=hoisted gives a classic nested node_modules (no pnpm links, correct version per package), so the folder
# can be zipped, copied and installed anywhere. (Flattening the pnpm store by hand broke packages that need two versions.)
Run "Collect the API with its production packages" { corepack pnpm --config.node-linker=hoisted --filter api deploy --prod --legacy "$app\api" }
# (deploy may already carry these folders: copy their contents over, never nest them)
foreach ($d in "dist", "migrations") {
  New-Item -ItemType Directory -Force "$app\api\$d" | Out-Null
  Copy-Item "api\$d\*" "$app\api\$d" -Recurse -Force
}
Copy-Item "api\migrate-mongo-config.mjs", "api\init-replset.cjs", "api\reset-admin.cjs", "api\check-mongo.cjs" "$app\api"

# The /api/* rewrite is fixed when the web app is built: the API always listens on port 5000 here.
$env:API_BASE_URL = "http://localhost:5000"
$env:NEXT_TELEMETRY_DISABLED = "1"
# `next build` can stop once at the end with an "upgrade recommendation" and succeed when run again: allow one retry.
Write-Host "==> Build the web app"
corepack pnpm --filter web build
if ($LASTEXITCODE -ne 0) {
  Write-Host "(web build stopped; running it once more)"
  corepack pnpm --filter web build
  if ($LASTEXITCODE -ne 0) { throw "Build the web app failed (exit $LASTEXITCODE)" }
}
Write-Host "==> Collect the web app"
cmd /c "xcopy `"web\.next\standalone`" `"$app\web`" /E /I /H /Q /Y" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Copying the web app failed" }
& "$PSScriptRoot\flatten-pnpm.ps1" -Root "$app\web"
New-Item -ItemType Directory -Force "$app\web\web\.next" | Out-Null
Copy-Item "web\.next\static" "$app\web\web\.next\static" -Recurse
Copy-Item "web\public" "$app\web\web\public" -Recurse

$n = (Get-ChildItem $app -Recurse -File | Measure-Object).Count
Write-Host ""
Write-Host "Done: $app ($n files). Now: dotnet build manager -c Release   (or scripts\build-setup.ps1 for NSInvoice-Setup.exe)"
